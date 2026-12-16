"""Start three disposable, unfunded, loopback-only Fiber peers. No channel or payment calls."""
import json, os, secrets, socket, subprocess, tempfile, time, urllib.request
from pathlib import Path

def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        return sock.getsockname()[1]

def rpc(p,method,params=None):
    data=json.dumps(dict(jsonrpc="2.0",id=1,method=method,params=params or [])).encode()
    req=urllib.request.Request(f"http://127.0.0.1:{p}",data,{"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=4) as r:
        result=json.load(r)
    if "error" in result: raise RuntimeError(result["error"]["message"][:120])
    return result["result"]

def wait(f):
    for _ in range(70):
        try:
            v=f()
            if v:return v
        except OSError:pass
        time.sleep(.5)
    raise TimeoutError("Timed out waiting for peer")

binary=Path("fnn").resolve()
config=Path("config/testnet/config.yml").resolve()
assert "v0.10.1" in subprocess.check_output([binary,"--version"],text=True)
assert "chain: testnet" in config.read_text()
children=[]
with tempfile.TemporaryDirectory(prefix="ft-fiber-") as root:
    try:
        def spawn(name):
            path=Path(root)/name
            (path/"ckb").mkdir(parents=True)
            (path/"ckb/key").write_text(secrets.token_hex(32))
            (path/"ckb/key").chmod(0o600)
            p,listener=port(),port()
            env=dict(PATH=os.environ["PATH"],HOME=root,FIBER_SECRET_KEY_PASSWORD=secrets.token_hex(24),TOKIO_WORKER_THREADS="2")
            log=path/"run.log"
            with log.open("wb") as out:
                proc=subprocess.Popen([binary,"-d",path,"-c",config,
                    "--fiber-listening-addr=/ip4/127.0.0.1/tcp/"+str(listener),
                    "--fiber-announce-listening-addr=false",
                    "--fiber-auto-accept-channel-ckb-funding-amount=0",
                    "--rpc-listening-addr=127.0.0.1:"+str(p)],
                    env=env,stdout=out,stderr=out,stdin=subprocess.DEVNULL)
            children.append(proc)
            def ready():
                if proc.poll() is not None:
                    import re
                    print(re.sub(r"[A-Za-z0-9]{32,}","[redacted]",log.read_text()[-650:]))
                    raise RuntimeError("Node exited")
                return rpc(p,"node_info")
            info=wait(ready)
            assert int(info["auto_accept_channel_ckb_funding_amount"],16)==0
            print(name,"RPC ready, auto-accept off",flush=True)
            return p,listener,info
        hub,l,h=spawn("peer")
        clients=[spawn("creator"),spawn("tester")]
        assert len({h["pubkey"],*[x[2]["pubkey"] for x in clients]})==3
        for p,_,info in clients:
            assert h["chain_hash"]==info["chain_hash"]
            rpc(p,"connect_peer",[{"address":f"/ip4/127.0.0.1/tcp/{l}","save":False}])
            wait(lambda:any(peer["pubkey"]==h["pubkey"] for peer in rpc(p,"list_peers")["peers"]))
        wait(lambda:{x[2]["pubkey"] for x in clients} <= {peer["pubkey"] for peer in rpc(hub,"list_peers")["peers"]})
        assert not rpc(hub,"list_channels",[{"only_pending":True}])["channels"]
        print("Both distinct native nodes connected to the same peer. No channel or payment attempted.")
    finally:
        for c in children:
            if c.poll() is None:c.terminate()
        for c in children:
            try:c.wait(10)
            except subprocess.TimeoutExpired:c.kill();c.wait()

