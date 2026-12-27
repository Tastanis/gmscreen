# python slot.py <command...> : at most three heavy jobs at a time on this PC, whoever asks. Waits up to 50 s for a turn.
# Windows lets go of a turn by itself when the job ends, so nothing ever has to be cleared away.
import msvcrt,os,subprocess,sys,time
import ctypes
class M(ctypes.Structure):_fields_=[('l',ctypes.c_ulong),('load',ctypes.c_ulong)]+[(n,ctypes.c_ulonglong) for n in('tp','ap','tf','af','tv','av','ax')]
def room():m=M();m.l=ctypes.sizeof(M);ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m));return m.ap/2**30   # free memory in GB: nothing starts with less than 5, or the PC slows to a crawl
D=os.path.dirname(os.path.abspath(__file__));t0=time.time()
while time.time()-t0<50:
    if room()<5:time.sleep(1);continue
    for i in range(3):
        f=open(os.path.join(D,f'turn-{i}.lock'),'a+')
        try:f.seek(0);msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:f.close();continue
        sys.exit(subprocess.run(sys.argv[1:]).returncode)
    time.sleep(.4)
print('no free turn');sys.exit(9)
