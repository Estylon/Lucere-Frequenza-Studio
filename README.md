# Lucere Frequenza Studio

*[Versione italiana](README.it.md)*

A local studio for writing, listening to and exporting songs with [ACE Music](https://acemusic.ai/) V1 Flash, with a **Load LoRA** button for the LoRAs made with [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer).

The studio is a web page served from your own computer. It sends your requests to the official ACE Music engine through the engine's HTTP API, and adds what the engine does not have: projects, presets, bookmarks, A/B comparison, tagged exports and LoRA loading. The interface is in English, with Italian available from the menu at the top right.

This is an independent community project. It is not made or endorsed by the makers of ACE Music, and it does not include the engine or the model: the installer downloads both from their official sources.

## Requirements

- Windows 10/11, 64-bit
- An NVIDIA graphics card. Developed and tested on Windows 11 with an RTX 4090 (24 GB) only. The installer downloads the full-precision (BF16) weights; on cards with less memory the engine may not fit
- About 10 GB of disk space for the model weights, a few more for the engine's Python environment, and about 4 GB while a LoRA is loaded
- [Pinokio](https://pinokio.co/), or Node.js 22.13 or later. The studio itself needs no npm packages and no Python
- Optional: FFmpeg on the `PATH`, to write artist, album and cover into exported MP3 and FLAC files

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

## Load LoRA

The studio loads language-model LoRAs for ACE Music V1 Flash: the files made by [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer), which use the layout of the community LoRAs (tensors `<layer>/<module>/A` and `/B`, `rank` and `alpha` in the metadata). A file is about 120 MB at rank 32.

1. Press **Load LoRA**.
2. In **Import a LoRA file** choose the `.safetensors` file (up to 700 MB). It is copied into `app/data/adapters`.
3. Choose it in the list. The window shows its rank and, when the file has one, the trigger word that calls up the style.
4. Set the **strength**. 1 is the LoRA as it was trained. Higher values push the effect harder but the lyrics start to get lost; in our tests the words held up to about 1.2.
5. Press **Apply and restart the engine**. The studio builds a copy of the language model with the LoRA merged in (about 4 GB, a few seconds) and restarts the engine, which is ready again in one or two minutes. Generations in progress stop.

To go back, choose **Base model** and apply again. **Prepare for the next start** saves the choice without restarting.

**Automatic trigger word.** While a LoRA with a trigger word is in use, the studio puts the word at the start of every description (`word, description…`), also for requests sent through the API. It is not repeated when the description already starts with it, and an empty description stays empty. A line under the description field says which LoRA is in use. Untick **Add the trigger word … by itself** in the Load LoRA window to write it yourself: for the LoRA in use this takes effect at once, without a restart.

Why a copy: the official engine reads its weights once, at start, and cannot load a LoRA on top of the model. The studio keeps only the copy in use and deletes the other at each start, so there is at most one 4 GB copy on disk. The merge is done by the studio itself (`app/lora-merge.mjs`, plain Node) and gives the same numbers, bit for bit, as the reference formula `W + B·A · alpha/rank · strength` computed with PyTorch. Load LoRA needs the BF16 language model (`lm/model.safetensors`) and works when the studio starts the engine itself with the standard model folder.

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
| `GET /studio/adapters` | The LoRAs, the one in use and the one chosen for the next start |
| `POST /studio/adapters` | Import, choose, restart, trigger word (header `X-Studio: adapters`) |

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

// Load a LoRA at strength 1 and restart the engine with it ("name": "" is the base model)
const adapters = base + "/studio/adapters";
const headers = { "X-Studio": "adapters", "Content-Type": "application/json" };
await fetch(adapters, { method: "POST", headers, body: JSON.stringify({ name: "my_lora", scale: 1 }) });
await fetch(adapters + "?restart", { method: "POST", headers, body: "{}" });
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

# Load a LoRA at strength 1 and restart the engine with it
studio = {"X-Studio": "adapters"}
post("/studio/adapters", {"name": "my_lora", "scale": 1}, studio)
post("/studio/adapters?restart", {}, studio)
```

### Curl

```bash
curl http://127.0.0.1:8780/studio/status
curl -H "Content-Type: application/json" -d '{"caption":"Instrumental cinematic strings","duration":30}' http://127.0.0.1:8780/api/sessions
curl http://127.0.0.1:8780/api/sessions/ID/flac -o song.flac

# LoRAs: list, import a file, choose it at strength 1, restart the engine
curl http://127.0.0.1:8780/studio/adapters
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/octet-stream" --data-binary @lora-e10.safetensors "http://127.0.0.1:8780/studio/adapters?import=my_lora"
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"name":"my_lora","scale":1}' http://127.0.0.1:8780/studio/adapters
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{}' "http://127.0.0.1:8780/studio/adapters?restart"
# switch the automatic trigger word of the LoRA in use off (or on), without a restart
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{}' "http://127.0.0.1:8780/studio/adapters?trigger=off"
```

In PowerShell use `curl.exe` and mind the quoting of JSON bodies.

## Tests

```powershell
cd app
node --test
```

The tests cover the LoRA merge on a small made-up model and check that every text exists in both languages. They do not start the engine.

## Licence and responsible use

The code of this project is under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE) for credits.

The ACE Music V1 Flash engine and weights are not part of this project and have their own terms: the [ACE Music v1 Flash Community License](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE) allows commercial use within limits (above a revenue threshold, or to offer music generation as a service, a separate licence from its makers is needed). Read the agreement itself; this summary is not legal advice. A model with a LoRA merged in is a derivative of the model and falls under the same licence. Its acceptable-use rules apply to what you generate: among other things, do not imitate the voice of a real, identifiable singer without their consent, and train LoRAs only on music you have the right to use.
