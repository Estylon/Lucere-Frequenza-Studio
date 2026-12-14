# Lucere Frequenza Studio

*[Versione italiana](README.it.md)*

A local studio for writing, listening to and exporting songs with [ACE Music](https://acemusic.ai/) V1 Flash, with a **LoRA** button for the LoRAs made with [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer).

The studio is a web page served from your own computer. It sends your requests to the official ACE Music engine through the engine's HTTP API, and adds what the engine does not have: projects, presets, bookmarks, A/B comparison, tagged exports, an audio converter and LoRA loading. The interface is in English, with Italian available from the menu at the top right.

This is an independent community project. It is not made or endorsed by the makers of ACE Music, and it does not include the engine or the model: the installer downloads both from their official sources.

## Requirements

- Windows 10/11, 64-bit
- An NVIDIA graphics card. Developed and tested on Windows 11 with an RTX 4090 (24 GB) only. The installer downloads the full-precision (BF16) weights; on cards with less memory the engine may not fit
- About 10 GB of disk space for the model weights, a few more for the engine's Python environment, and about 4 GB more only if a LoRA on the language model has to be merged into a copy of the model, or about 6 GB for a LoRA on the DiT (see [LoRA](#lora))
- [Pinokio](https://pinokio.co/), or Node.js 22.13 or later. The studio itself needs no npm packages and no Python
- Optional: FFmpeg on the `PATH`, to write artist, album and cover into exported MP3 and FLAC files and to [convert audio files](#convert-audio)

## Using it in Pinokio

1. Open **Lucere Frequenza Studio** and press **Install**. It downloads the official engine for Windows x64 from the [ACE Music V1 Flash releases](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases), checks its SHA-256, runs the engine's own setup, and lets the engine download the model weights (about 10 GB) if they are not there yet.
2. Press **Start**. **Open the studio** appears as soon as the page is available. Wait until the state at the top says **Engine ready** (one or two minutes the first time).
3. For a first try press **Load an example** and generate one 30-second variation. The player plays the preview while the song is still being made.

**Update** pulls this repository and installs the latest official engine. **Reset** removes only the local installation of the engine; the model weights, your songs and your LoRAs are kept.

Under Pinokio the weights live in `<Pinokio home>/checkpoints/ACE-Music-V1-Flash`, outside the launcher folder, so they survive a reinstall. Your songs are in `app/data/songs`, projects and presets in `app/data/studio.sqlite`, LoRAs in `app/data/adapters`.

## Using it without Pinokio

```powershell
cd app

# Install the official engine, its environment and the model weights
node engine.mjs

# Start the studio and the engine, then open the printed address
node server.mjs --port 8780

# Or connect the studio to an ACE Music service that is already running
node server.mjs --port 8780 --ace-url http://127.0.0.1:23765
```

Without Pinokio the weights go to `app/models/ACE-Music-V1-Flash`. Use `--models <folder>` (for both commands) or the `ACEMUSIC_MODELS` variable to keep them elsewhere. Other options: `--out <folder>` for the songs, `--studio-data <folder>` for projects and presets, `--staged` to load fewer models at the same time (slower, no live preview overlap). `ACEMUSIC_BIN` points to an engine you installed yourself, `FREQUENZA_ENGINE_DIR` to another copy's `app/.engine` folder, and `FREQUENZA_FFMPEG` to FFmpeg.

If you already have the engine archive, run `node engine.mjs --archive "C:\path\acemusic-windows-amd64.zip"` with its `.sha256` file next to it.

## Writing and listening

- Choose a song with lyrics or an instrumental. The description says how it should sound: style, instruments, mood, type of voice. Write the lyrics with `[Verse]`, `[Chorus]` and the other section tags; the buttons insert them at the cursor.
- Set the length and the number of variations. **Advanced settings** holds BPM, key, beats per bar, seed and an optional ABC score.
- Every finished track can be downloaded as MP3, FLAC or WAV, renamed and marked as a favourite. A running generation can be paused, continued or stopped. **Regenerate from a point** keeps the start of a song and writes the rest again.
- **Project** filters the library and assigns new songs to the active project. A project keeps a draft, an artist, an album and a cover; exports of its songs carry them as tags.
- Pick a track as **A** and another as **B**, then **Compare A/B**: the player keeps the position when you switch.
- **My presets** saves the description and the musical settings. **Bookmarks** mark points of a song to return to, or to regenerate from.

## Free VRAM and Reload model

Next to the engine's state, at the top of the page, there is one button that changes with the state.

- **Free VRAM** stops the engine, which is the only part of the studio that uses the graphics card, so that its memory goes back to other programs (a game, another AI program, a video editor). The page stays open: songs, projects, presets and the LoRA choices are kept, and you can still listen to the library's saved songs, download them and convert audio. A song being generated or waiting in the queue is interrupted: the page asks before doing it.
- **Reload model** starts the engine again, with the LoRA choices as they are at that moment. It takes as long as a normal start (one to three minutes); the state reads *Loading engine* and then *Engine ready*.

While the model is unloaded the state reads *Model unloaded · VRAM free* and Generate is off. The button is shown only when the studio started the engine itself: with `--ace-url` the engine belongs to another program, which is where to stop and start it. If the engine stopped for another reason, the same button offers to start it again.

## Convert audio

**Convert audio**, next to the LoRA button, turns an audio file from your computer into another format: a FLAC into an MP3, for example.

1. Press **Convert audio** and choose the file (up to 2 GB; anything FFmpeg can read, the sound of a video included).
2. Choose the format and, where there is a choice, the quality: MP3 (320, 256, 192 or 128 kbps), FLAC, WAV (24 or 16 bit), M4A with AAC (256, 192 or 128 kbps), OGG Vorbis (256, 192 or 128 kbps), Opus (192, 128 or 96 kbps).
3. Press **Convert**. The browser saves the new file under the name of the original, with the new extension.

The conversion is done on your computer by FFmpeg, which has to be on the `PATH` (or named by the `FREQUENZA_FFMPEG` variable); the window lists only the formats your FFmpeg can write. Nothing is sent anywhere and the engine is not involved, so it works while the engine is loading or off. Title, artist and album are kept; the cover picture is kept in MP3 and FLAC. The studio keeps the converted file in its data folder only until the next conversion, or for fifteen minutes, and converts one file at a time.

## LoRA

The **LoRA** button opens a window with two cards, one for each kind of LoRA that [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer) makes. The two can be used together, and both are applied while the engine runs.

- **Composition**: LoRAs on the language model, which writes the song (melody, structure, style, voice). They use the layout of the community LoRAs for ACE Music V1 Flash (tensors `<layer>/<module>/A` and `/B`, `rank` and `alpha` in the metadata); a file is about 120 MB at rank 32.
- **Sound · DiT · experimental**: LoRAs on the DiT, the part of the model that turns the composition into sound (timbre, instruments, the feel of the mix). Such a file says `target: dit` in its metadata and names the tensors of `dit/weights.safetensors` it changes (`<tensor name>.A` and `.B`); it is about 63 MB at rank 16 and has no trigger word.

1. Press **LoRA**. The button says how many LoRAs are in use (*LoRA · 1 active*).
2. The first time, open **Where the LoRAs come from** and tell the studio where your LoRAs are:
   - **Folder of the trainings**: write the full path of the `data/runs` folder of Lucere AFV1 Trainer and press **Read this folder**. Every training appears in the lists with all the versions it has saved, also while it is still running (open the window again to see the new ones). Any other folder of LoRA files works too, up to three levels of subfolders. Nothing is copied.
   - **Import a LoRA file**: choose a `.safetensors` file (up to 700 MB). It is copied into `app/data/adapters` and listed under *Imported into the studio*.
3. In the card of the kind you want, choose the **Training** and then the **Version**. The trainer saves a LoRA once per epoch: the list shows the epoch of each file and marks *best on held-out songs*, the version with the lowest error on the songs the trainer keeps aside, which is the one proposed when you pick a training. It is a good place to start, but your ear decides. Small labels under the lists show the rank, the size, the trigger word, the audio tokenizer the trainer used and the *held-out loss*, which only compares versions of the same training.
4. Set the **strength**. 1 is the LoRA as it was trained. On the composition, higher values push the effect harder but the lyrics start to get lost; in our tests the words held up to about 1.2.
5. Press **Apply now**. The LoRA is in use from the next song: the engine is not restarted and nothing is written next to the model. The same goes for a change of strength, another version, **None · base model** or **None · original DiT**.

The studio refuses a change while a song is being made or is waiting in the queue: a song is made in several steps, and a change in between would mix two models in one song. Wait for it to finish and apply again.

**Automatic trigger word.** While a composition LoRA with a trigger word is in use, the studio puts the word at the start of every description (`word, description…`), also for requests sent through the API. It is not repeated when the description already starts with it, and an empty description stays empty. A line under the description field says which LoRAs are in use. Untick **Add the trigger word … by itself** in the Composition card to write it yourself: for the LoRA in use this takes effect at once, without a restart.

### How it works

The engine has no option for LoRAs. The studio adds them from outside, without changing any file of the engine or of the model:

- At start it builds a small Python environment in `app/data/lora-runtime/python` that points to the engine's own environment and adds two plugins from `app/lora-runtime`. It takes a few seconds, once per engine version. It then starts the engine with `serve --ar-python <that environment> --audio-python <that environment>`.
- **Composition.** The engine's language model runs on [vLLM](https://github.com/vllm-project/vllm), which can add a LoRA to each request. The vLLM plugin (`frequenza_lora.py`) turns that support on and gives every request the LoRA named in `app/data/lora-runtime/state.json`, which **Apply now** rewrites. The LoRA is converted once into the layout vLLM reads and kept in `app/data/lora-runtime/cache` (only the one in use).
- **Sound.** The DiT runs in the engine's audio worker. There the second plugin (`frequenza_dit_lora.py`) reads `app/data/lora-runtime/dit-state.json` before each piece of audio is made and sets each weight the LoRA touches to `W + B·A · alpha/rank · strength`, always starting again from the original weight read from `dit/weights.safetensors`. Another LoRA or strength never builds on the previous one, and going back to the original DiT gives the original weights exactly. Changing a DiT LoRA takes a few seconds, at the start of the next song.

What to expect, measured on the one machine this was tested on (Windows 11, RTX 4090):

- Composition: the result matches the merged copy within rounding, the same seed with the same LoRA gives the same song again, and a song with a LoRA takes a little longer than one without (a 45-second song took 17 to 18 seconds on the base model and 21 to 25 with a LoRA). With run-time loading switched on, the base model rounds its numbers slightly differently too, so a seed you noted with an earlier version of the studio may now give a different song.
- Sound: in a check on the processor the weights in memory were, bit for bit, those of a copy of the DiT with the LoRA merged in, and back to the original ones after removing it. On the graphics card, the same 30-second song with the same seed, made three times (original DiT, DiT LoRA applied at once, original DiT again), gave the same composition with a different sound the second time, and the first and the third audio files identical sample for sample. Each song took 8 to 10 seconds with or without the LoRA. How much you hear depends on the LoRA: in the trainer's own tests the effect of a DiT LoRA was small.

### A sound LoRA in a part of the steps only (experimental)

Flash makes each piece of audio in 15 steps: the first ones set the structure and the overall timbre, the last ones the fine detail. In the **Sound** card, under the strength, **Steps it acts in** lets the LoRA work in some of these steps only:

- **All** (steps 1 to 15): as always.
- **Start only** (steps 1–8): the original DiT does the last steps. The idea is a cleaner sound with the style a little less marked.
- **End only** (steps 9–15): the opposite.
- Or write the first and the last step yourself.

Then press **Apply now**: it counts from the next song. The state at the top of the card shows the steps in use ("… × 0.70 · steps 1–8"). Judge it by ear, with the same seed and the same description.

**How it works.** With a part of the steps, the plugin also keeps in video memory the original values of the matrices the LoRA changes (about 2.5 GB more with the trainer's LoRAs, which touch 151 matrices, half the DiT) and swaps the two sets between one step and the next: inside the chosen steps the weights are exactly those of the LoRA always on, outside exactly the original ones. Between songs the LoRA's weights stay in place. If there is not enough video memory for the second set, the LoRA stays on in every step and the card says so. Going back to **All** gives that memory back.

**Limits.** It only works when the LoRA is loaded while the engine runs: not in low-VRAM mode, not with a compiled DiT, not with a merged copy (there the LoRA is in every step and the studio refuses the choice).

**What was measured** (December 2026, a 24 GB card, one DiT LoRA at 0.7, 60 seconds of a sung rock song rendered again with the same notes and the same noise for each choice):

| Choice | Distance from the LoRA in every step | Distance from the original DiT |
|---|---|---|
| Original DiT | 0.94 | 0 |
| Every step | 0 | 0.94 |
| Steps 1–5 | 0.40 | 0.86 |
| Steps 1–8 (Start only) | 0.35 | 0.90 |
| Steps 1–11 | 0.29 | 0.92 |
| Steps 9–15 (End only) | 0.86 | 0.32 |
| Every step, other noise | 0.99 | 1.22 |

(distance between mel spectra: 0 is the same sound; the last row shows how far a song moves when only the starting noise changes.) In words: the LoRA's imprint is made almost entirely in the first steps. With **Start only** the song stays close to the one with the LoRA always on, and the original model finishes the detail; with **End only** the song stays almost that of the original model. The numbers say how much changes, not whether it is better: whether Start only sounds cleaner is for your ear, and this is one song with one LoRA.

Inside the studio, with steps 1–8 chosen from the card, a sung 60-second song took 23 seconds and a 3-minute one 48, with no errors (20 seconds for the 60-second one with every step). Video memory went from 18.8 to 22 GB of 24: it fits, with about 2.5 GB to spare.

### When a copy of the model is still made

In these cases the button reads **Apply and restart the engine**, and the studio does what earlier versions did: it builds a copy with the LoRA merged in and restarts the engine on it, which is ready again in two to three minutes. Generations in progress stop. **Prepare for the next start** saves the choice (and builds the copy) without restarting.

- Composition: the LoRA has a rank above 64, or the engine is not running the full-precision (BF16) model. The copy of the language model is about 4 GB and takes a few seconds (`serve --target`).
- Sound: the engine runs in its low-VRAM mode (`ACEMUSIC_LOW_VRAM=1`) or with a compiled DiT (`ACEMUSIC_COMPILE=1`), where the weights cannot be changed in place. The copy of the `dit` folder is about 6 GB in `app/data/adapters` and took 5 to 13 seconds on our machine (`serve --dit`). A DiT LoRA chosen this way moves to run-time loading by itself at the next normal start, and its copy is deleted.
- A model did not load with the plugins. The studio notices, starts the engine again without them, and remembers this for that engine version (`app/data/lora-runtime/refused.json`; delete the file to try again, an engine update lifts it by itself).

The studio keeps only the copies in use and deletes the others at each start. The merge is done by the studio itself (`app/lora-merge.mjs`, plain Node) and gives the same numbers, bit for bit, as the reference formula computed with PyTorch. LoRAs need the BF16 model and work when the studio starts the engine itself with the standard model folder.

## Local API

The server listens on the loopback address only. It forwards generation, history and export to the engine; for every engine option see the [ACE Music V1 Flash HTTP documentation](https://github.com/ACE-Music/ACE-Music-V1-Flash/blob/main/docs/API.md). Error messages are in English, or in Italian with the header `X-Studio-Lang: it`.

| Method and path | Result |
| --- | --- |
| `GET /studio/status` | Start-up state, version and engine information |
| `GET /api/sessions?q=&sort=newest&offset=0` | The library, 20 songs per page |
| `POST /api/sessions` | One generation or a group of variations (`title` and `project_id` are handled by the studio) |
| `GET /api/sessions/{id}` | State and settings of a song |
| `GET /api/sessions/{id}/events?since=0` | Progress, score and the range of PCM samples available |
| `GET /api/sessions/{id}/pcm?start=0&end=48000` | One second of 48 kHz stereo float32 PCM, when available |
| `GET /api/sessions/{id}/flac` | The audio file; `wav` and `mp3` too. Add `?download=Title` for a named, tagged download |
| `POST /api/sessions/{id}/pause`, `resume`, `stop` | Control of the generation |
| `POST /api/sessions/{id}/song` | Change title and rating |
| `POST /api/sessions/{id}/retake` | A new song that keeps the start up to `seconds` |
| `GET /studio/workspace` | Projects, presets and the project of each song |
| `GET /studio/adapters` | The LoRAs (each with its `kind`, `lm` or `dit`), the one in use, the one chosen for the next start, the LoRA folder, `live`: whether a choice is applied at once, `dit`: the DiT LoRA in use and the one for the next start, `ditLive`: whether a DiT LoRA is applied at once, `ditRuntime`: whether the engine changes the DiT while it runs (no copy), `ditProblem`: why the chosen DiT LoRA is not playing, `ditSteps`: the number of solver steps (15; a DiT choice that acts in a part of them has `first` and `last`). A LoRA read from the trainer's runs folder also has its `epoch`, `tokenizer`, `held` (held-out loss) and `best` |
| `POST /studio/adapters` | Import, choose, LoRA folder, restart, trigger word, DiT LoRA (header `X-Studio: adapters`) |
| `POST /studio/engine?unload` | Stops the engine and frees the graphics memory (header `X-Studio: engine`); answers like `/studio/status`, with `readiness: "unloaded"` |
| `POST /studio/engine?reload` | Starts the engine again (same header); the answer comes at once, with `readiness: "warming"` |
| `GET /studio/convert` | The formats FFmpeg can write here, each with its quality choices |
| `POST /studio/convert?format=mp3&quality=320` | Converts the audio file sent as the body (header `X-Studio: convert`); answers `id`, `format` and `bytes` |
| `GET /studio/convert?get=ID&download=Name` | The converted file, as a download |

### JavaScript

```javascript
const base = "http://127.0.0.1:8780";
const response = await fetch(base + "/api/sessions", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ caption: "Instrumental jazz trio, brushed drums", duration: 30, batch: 1 })
});
if (!response.ok) throw new Error((await response.json()).error);
const { id } = await response.json();
console.log(base + "/api/sessions/" + id + "/events?since=0");

// Use a LoRA at strength 1 ("name": "" is the base model). The answer says whether it is in use at once
// ("live": true) or the engine has to restart with it.
const adapters = base + "/studio/adapters";
const headers = { "X-Studio": "adapters", "Content-Type": "application/json" };
const choice = await fetch(adapters, { method: "POST", headers, body: JSON.stringify({ name: "my_lora", scale: 1 }) });
if (!(await choice.json()).live) await fetch(adapters + "?restart", { method: "POST", headers, body: "{}" });

// Convert an audio file (a File or Blob) to MP3 at 320 kbps, then read the result
const sent = await fetch(base + "/studio/convert?format=mp3&quality=320", {
  method: "POST", headers: { "X-Studio": "convert", "Content-Type": "application/octet-stream" }, body: file
});
const mp3 = await (await fetch(base + "/studio/convert?get=" + (await sent.json()).id)).blob();
```

### Python

```python
import json
from urllib.request import Request, urlopen

base = "http://127.0.0.1:8780"

def post(path, payload, headers=None):
    request = Request(base + path, data=json.dumps(payload).encode(),
                      headers={"Content-Type": "application/json", **(headers or {})}, method="POST")
    with urlopen(request) as response:
        return json.load(response)

print(post("/api/sessions", {"caption": "Solo piano, moonlit and calm", "duration": 30})["id"])

# Use a LoRA at strength 1; restart the engine only if it could not be applied at once
studio = {"X-Studio": "adapters"}
if not post("/studio/adapters", {"name": "my_lora", "scale": 1}, studio)["live"]:
    post("/studio/adapters?restart", {}, studio)

# Convert an audio file to MP3 at 320 kbps, then save the result
with open("song.flac", "rb") as source:
    request = Request(base + "/studio/convert?format=mp3&quality=320", data=source.read(), method="POST",
                      headers={"X-Studio": "convert", "Content-Type": "application/octet-stream"})
with urlopen(request) as response:
    converted = json.load(response)["id"]
with urlopen(base + "/studio/convert?get=" + converted) as response, open("song.mp3", "wb") as target:
    target.write(response.read())
```

### Curl

```bash
curl http://127.0.0.1:8780/studio/status
curl -H "Content-Type: application/json" -d '{"caption":"Instrumental cinematic strings","duration":30}' http://127.0.0.1:8780/api/sessions
curl http://127.0.0.1:8780/api/sessions/ID/flac -o song.flac

# convert an audio file: send it, then fetch the result with the id of the answer
curl -X POST -H "X-Studio: convert" -H "Content-Type: application/octet-stream" --data-binary @song.flac "http://127.0.0.1:8780/studio/convert?format=mp3&quality=320"
curl "http://127.0.0.1:8780/studio/convert?get=ID" -o song.mp3

# LoRAs: list, import a file, choose it at strength 1 (the answer has "live": true when it is in use at once),
# restart the engine (only needed when "live" is false)
curl http://127.0.0.1:8780/studio/adapters
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/octet-stream" --data-binary @lora-e10.safetensors "http://127.0.0.1:8780/studio/adapters?import=my_lora"
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"name":"my_lora","scale":1}' http://127.0.0.1:8780/studio/adapters
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{}' "http://127.0.0.1:8780/studio/adapters?restart"
# read LoRAs from a folder of yours, in place ("" stops using it); they are then named "dir:<path inside the folder>"
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"folder":"D:/Music/LoRA"}' "http://127.0.0.1:8780/studio/adapters?folder"
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"name":"dir:my_run/lora-e10","scale":1}' http://127.0.0.1:8780/studio/adapters
# switch the automatic trigger word of the LoRA in use off (or on), without a restart
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{}' "http://127.0.0.1:8780/studio/adapters?trigger=off"
# a LoRA for the DiT ("" is the original DiT): in use from the next song when the answer has "live": true;
# otherwise (low-VRAM mode) a copy of the DiT is built and the engine uses it after a restart
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"name":"dir:my_run/my_run_dit_lora-e04","scale":1}' "http://127.0.0.1:8780/studio/adapters?dit"
# the same LoRA in steps 1 to 8 of 15 only ("first" and "last"; leave them out for every step)
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"name":"dir:my_run/my_run_dit_lora-e04","scale":1,"first":1,"last":8}' "http://127.0.0.1:8780/studio/adapters?dit"
```

In PowerShell use `curl.exe` and mind the quoting of JSON bodies.

## Tests

```powershell
cd app
node --test
```

The tests cover the LoRA merge (language model and DiT) on a small made-up model, the names of the LoRAs read from a folder and the reading of the trainer's diary, and check that every text exists in both languages. They do not start the engine and do not run FFmpeg.

The choice of steps of a sound LoRA has its own check, run with the engine's Python on a small made-up model (no graphics card needed): `python -I tests/dit_lora_window_test.py` from `app`. At each call of the model it checks which weights are in place.

## Licence and responsible use

The code of this project is under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE) for credits.

The ACE Music V1 Flash engine and weights are not part of this project and have their own terms: the [ACE Music v1 Flash Community License](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE) allows commercial use within limits (above a revenue threshold, or to offer music generation as a service, a separate licence from its makers is needed). Read the agreement itself; this summary is not legal advice. A model with a LoRA merged in is a derivative of the model and falls under the same licence. Its acceptable-use rules apply to what you generate: among other things, do not imitate the voice of a real, identifiable singer without their consent, and train LoRAs only on music you have the right to use.
