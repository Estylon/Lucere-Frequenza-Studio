"""Listens to one song for a cover and writes down its score (cover.mjs starts this).

The model that listens is the one Lucere AFV1 Trainer uses for its own songs, SheetSage2-Refined, where the trainer
keeps it. This file runs with the trainer's Python and calls the trainer's own code; nothing in the trainer's folder
is changed. The log, which the trainer writes in its data folder, goes in the cover's folder instead. The words and
the description of a song are written by two other models, which need no Python (listener.mjs).

  python cover_listen.py --trainer DIR --check
  python cover_listen.py --trainer DIR --folder DIR      the folder holds song.flac, and song.lyrics.txt if known

The score is refused when a song has words but no sung notes were told apart, and that can be known only from the
words. Progress goes to standard output, one JSON object a line. The program ends when its standard input closes, so
it never outlives the studio, and the model it started ends with it.
"""
import argparse, json, os, sys, threading, time
from pathlib import Path


def say(kind, **data):
    print(json.dumps(dict(t=kind, **data), ensure_ascii=False), flush=True)


def run(step, module, start):
    """One step, from its start to its end. Returns whether the file was written."""
    say('step', step=step, loading=True)
    try:
        start()
        loading = True
        while True:
            job = module.job()
            if loading and not job.get('loading'):
                loading = False
                say('step', step=step, loading=False)
            if job['state'] != 'running':
                break
            time.sleep(0.3)
        problem = job.get('error') or next((item['error'] for item in job.get('failed', [])), None)
        if not problem and not job.get('written'):
            problem = 'nothing was written'
    except ValueError as error:             # the trainer's way of saying that it cannot start
        job, problem = {}, str(error)
    if problem:
        say('failed', step=step, error=problem)
        return False
    say('written', step=step, notes=[item['note'] for item in job.get('notes', [])])
    return True


def main():
    options = argparse.ArgumentParser()
    options.add_argument('--trainer', required=True)
    options.add_argument('--folder')
    options.add_argument('--check', action='store_true')
    options = options.parse_args()
    sys.path.insert(0, str(Path(options.trainer).resolve()))
    from backend import jobs, paths, scores

    if options.check:
        say('check', score=bool(scores.installed()), training=[run['name'] for run in jobs.running()])
        return

    # The studio's end of the line is kept on a handle of our own, and standard input becomes an empty one. The programs
    # started from here inherit standard input, and on Windows one that inherits a pipe with a read in progress hangs
    # as it starts.
    line = os.dup(0)
    empty = os.open(os.devnull, os.O_RDONLY)
    os.dup2(empty, 0)
    os.close(empty)

    def leave_with_the_studio():
        try:
            while os.read(line, 1):
                pass
        finally:
            scores.stop()
            os._exit(1)
    threading.Thread(target=leave_with_the_studio, daemon=True).start()

    folder = Path(options.folder).resolve()
    paths.DATA = folder                     # where the module writes its log
    run('score', scores, lambda: scores.start(folder))
    sys.stdout.flush()
    os._exit(0)                             # the thread above is still waiting on standard input


if __name__ == '__main__':
    main()
