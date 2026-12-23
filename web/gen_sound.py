import sys, os, time, asyncio
os.environ.update(SDL_VIDEODRIVER="dummy", SDL_AUDIODRIVER="dummy", CARSIM_MOBILE="1", CARSIM_AUTOQUIT="8")
sys.path.insert(0, "/home/user/pygame")
import car_simulator as cs
cs.SOUND_CACHE_DIR = sys.argv[1]
t=time.time(); asyncio.run(cs.main()); print("done", time.time()-t)
