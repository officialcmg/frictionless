"""Exercise local admission races. Requires a PostgreSQL installation on PATH."""
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

# This probe starts a disposable server on its own Unix socket. No external DB.
env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
with TemporaryDirectory(prefix="ft-", dir="/tmp") as tmp:
    data = str(Path(tmp) / "data")
    def call(*args):
        return run(args, check=True, env=env, text=True, capture_output=True).stdout.strip()

    def sql(q):
        return call("psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-h", tmp,
                    "-U", "probe", "-d", "postgres", "-c", q)

    call("initdb", "-U", "probe", "-D", data, "-A", "trust", "--no-locale", "-E", "UTF8")
    call("pg_ctl", "-D", data, "-l", tmp + "/log", "-o",
         f"-k {tmp} -c listen_addresses='' -c fsync=off", "-w", "start")
    try:
        sql("""
        create table capacity(id int primary key, free bigint check(free>=0));
        create table study(id int primary key, slots int check(slots>=0));
        create table claim(id int primary key, peer int, sid int, amount bigint);
        insert into capacity values(1,450),(2,450),(3,151);
        insert into study values(1,1),(2,1),(3,2);
        create function admit(k int,p int,s int,n bigint) returns boolean language plpgsql as $$
        begin
          if n<=0 then return false; end if;
          insert into claim values(k,p,s,n) on conflict do nothing;
          if not found then return false; end if;
          update capacity set free=free-n where id=p and free>=n;
          if not found then raise exception 'insufficient'; end if;
          perform pg_sleep(0.05);
          update study set slots=slots-1 where id=s and slots>0;
          if not found then raise exception 'full'; end if;
          return true;
        exception when raise_exception then return false;
        end $$;
        """)
        def race(a,b):
            with ThreadPoolExecutor(2) as pool:
                results=list(pool.map(sql,[a,b]))
                assert sorted(results)==["f","t"],results

        race("select admit(1,1,1,400)", "select admit(2,2,1,400)")
        assert sql("select sum(free) from capacity where id<=2")=="500"
        sql("truncate claim; update capacity set free=450 where id=1;")
        race("select admit(3,1,2,400)", "select admit(4,1,3,400)")
        assert sql("select free from capacity where id=1")=="50"
        assert sql("select admit(5,3,3,400)")=="f"
        assert sql("select count(*) from claim")=="1"
        sql("truncate claim; update capacity set free=900 where id=1; update study set slots=2 where id=3;")
        race("select admit(6,1,3,400)", "select admit(6,1,3,400)")
        assert sql("select free from capacity where id=1")=="500"
        assert sql("select slots from study where id=3")=="1"
        print("Passed: final slot, capacity race, rollback, 151/400 shortfall, duplicate claim")
    finally:
        call("pg_ctl", "-D", data, "-m", "fast", "-w", "stop")

