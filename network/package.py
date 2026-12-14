from pathlib import Path
import zipfile,hashlib,subprocess
subprocess.run(['node','build.cjs'],check=True)
files='Demo.cmd Install.cmd Open.url Start.cmd Stop.cmd install.cjs pilot.cjs server.cjs rollover.cjs index.html shell.js ward.html ward.js README.md'.split()
for f in files:
    if f.endswith(('.js','.cjs')):
        subprocess.run(['node','--check',f],check=True)
archive=Path('NeoPN-Network.zip')
with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for f in files:
        data=Path(f).read_bytes()
        if f.endswith(('.cmd','.url')):data=data.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')
        z.writestr(zipfile.ZipInfo(f,(2026,12,14,0,0,0)),data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
print(hashlib.sha256(archive.read_bytes()).hexdigest(),archive)
