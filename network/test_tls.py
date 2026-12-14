"""TLS via isolated loopback test certificate and a temporary test-only bind address."""
import tempfile,pathlib,subprocess,os,shutil,ssl,http.client,json,time
path=pathlib.Path
with tempfile.TemporaryDirectory() as d:
    fn=path(d)/'server.cjs'
    shutil.copyfile('rollover.cjs',path(d)/'rollover.cjs')
    fn.write_text(path('server.cjs').read_text().replace('!/^(10','!/^(127\\.|10'))
    subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=ward.test','-addext','subjectAltName=DNS:ward.test','-keyout','server.key','-out','server.crt'],cwd=d,stderr=subprocess.DEVNULL,check=True)
    (path(d)/'lan.json').write_text('{"address":"127.0.0.1","dns":"ward.test"}')
    subprocess.check_output(['node',fn,'init'],cwd=d)
    proc=subprocess.Popen(['node',fn],cwd=d,stdout=subprocess.PIPE)
    try:
        assert b'https://ward.test:8443' in proc.stdout.readline()
        import socket
        orig=socket.getaddrinfo
        socket.getaddrinfo=lambda host,*args:orig('127.0.0.1' if host=='ward.test' else host,*args)
        for origin,status in [('https://ward.test:8443',401),('https://other.test',403)]:
            c=http.client.HTTPSConnection('ward.test',8443,context=ssl.create_default_context(cafile=str(path(d)/'server.crt')))
            c.request('POST','/api/sync','{}',{'Origin':origin,'Content-Type':'application/json'})
            assert c.getresponse().status==status
            c.close()
        print('TLS and origin validation OK')
    finally:
        proc.terminate();proc.wait()
