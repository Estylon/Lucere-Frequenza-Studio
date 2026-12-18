# Lucere Frequenza Studio

*[Versione italiana](README.it.md)*

A local studio for writing, listening to and exporting songs with [ACE Music](https://acemusic.ai/) V1 Flash, with a **LoRA** button for the LoRAs made with [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer).

The studio is a web page served from your own computer. It sends your requests to the official ACE Music engine through the engine's HTTP API, and adds what the engine does not have: projects, presets, bookmarks, A/B comparison, a score editor, [covers](#cover), tagged exports, an audio converter, mastering, separate tracks (stems), help with lyrics and style from your own Ollama, and LoRA loading. The interface is in English, with Italian available from the menu at the top right.

This is an independent community project. It is not made or endorsed by the makers of ACE Music, and it does not include the engine or the model: the installer downloads both from their official sources.

## Requirements

- Windows 10/11, 64-bit
- An NVIDIA graphics card. Developed and tested on Windows 11 with an RTX 4090 (24 GB) only. The installer downloads the full-precision (BF16) weights; on cards with less memory the engine may not fit
- About 10 GB of disk space for the model weights, a few more for the engine's Python environment, and about 4 GB more only if a LoRA on the language model has to be merged into a copy of the model, or about 6 GB for a LoRA on the DiT (see [LoRA](#lora))
- [Pinokio](https://pinokio.co/), or Node.js 22.13 or later. The studio itself needs no npm packages and no Python
- FFmpeg, for [covers](#cover), [mastering](#mastering), the waveform, [separate tracks](#separate-tracks-stems), [converting audio files](#convert-audio) and writing artist, album and cover into exported MP3 and FLAC files. Pinokio comes with it; without Pinokio, put it on the `PATH` or name it with the `FREQUENZA_FFMPEG` variable. Without FFmpeg the rest of the studio works and these parts say what is missing
- Only for [covers](#cover) of recordings: [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer) on the same computer, with its transcriber and its score writer
- About 582 MB for DeFormer, the 12-instrument separator, which **Install** downloads on computers with an NVIDIA card (see [separate tracks](#separate-tracks-stems)); it needs at least 10 GB free on the card to run (a 12 GB card), and runs at full speed with about 16 GB
- Optional: about 84 MB for Demucs, downloaded by the studio the first time you ask for [separate tracks](#separate-tracks-stems) with it, and about 110 MB for the stems of each three-minute song (about 300 MB for four minutes with DeFormer)
- Optional: [Ollama](https://ollama.com/) on the same computer with a model of your choice, for the [writing help](#writing-help-and-simple-mode). The studio does not install it and does not download models

## Using it in Pinokio

1. Open **Lucere Frequenza Studio** and press **Install**. It downloads the official engine for Windows x64 from the [ACE Music V1 Flash releases](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases), checks its SHA-256, runs the engine's own setup, and lets the engine download the model weights (about 10 GB) if they are not there yet. On a computer with an NVIDIA card it then downloads DeFormer for [separate tracks](#separate-tracks-stems) (about 582 MB); if that fails, the installation goes on and the window can download it later.
2. Press **Start**. **Open the studio** appears as soon as the page is available. Wait until the state at the top says **Engine ready** (one or two minutes the first time).
3. For a first try press **Load an example** and generate one 30-second variation. The player plays the preview while the song is still being made.

**Update** pulls this repository and installs the latest official engine. **Reset** removes only the local installation of the engine (and the downloaded copies of Demucs and DeFormer, which the window can fetch again); the model weights, your songs with their masters and stems, and your LoRAs are kept.

Under Pinokio the weights live in `<Pinokio home>/checkpoints/ACE-Music-V1-Flash`, outside the launcher folder, so they survive a reinstall. Your songs are in `app/data/songs`, projects and presets in `app/data/studio.sqlite`, LoRAs in `app/data/adapters`, masters in `app/data/masters`, stems in `app/data/stems`, covers in `app/data/covers`.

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

Without Pinokio the weights go to `app/models/ACE-Music-V1-Flash`. Use `--models <folder>` (for both commands) or the `ACEMUSIC_MODELS` variable to keep them elsewhere. Other options: `--out <folder>` for the songs, `--studio-data <folder>` for projects and presets, `--staged` to load fewer models at the same time (slower, no live preview overlap). `ACEMUSIC_BIN` points to an engine you installed yourself, `FREQUENZA_ENGINE_DIR` to another copy's `app/.engine` folder, `FREQUENZA_FFMPEG` to FFmpeg, and `LUCERE_TRAINER_DIR` to the folder of Lucere AFV1 Trainer (for [covers](#cover)).

If you already have the engine archive, run `node engine.mjs --archive "C:\path\acemusic-windows-amd64.zip"` with its `.sha256` file next to it.

## Writing and listening

On a wide screen the page has three columns that scroll on their own: the composition, your songs and the details of the chosen one. **Studio**, **Writing** and **Listening** at the top choose whether to see everything or one side only; on a phone you see one at a time. **Generate music** and the player are always in view.

- Choose a song with lyrics or an instrumental. The description says how it should sound: style, instruments, mood, type of voice. Write the lyrics with `[Verse]`, `[Chorus]` and the other section tags; the buttons insert them at the cursor.
- Set the length and the number of variations. **Advanced settings** holds BPM, key, beats per bar, seed and an optional ABC score.
- Every finished track can be downloaded as MP3, FLAC or WAV, renamed and marked as a favourite. A running generation can be paused, continued or stopped. **Regenerate from a point** keeps the start of a song and writes the rest again.
- **Project** filters the library and assigns new songs to the active project. A project keeps a draft, an artist, an album and a cover; exports of its songs carry them as tags.
- Pick a track as **A** and another as **B**, then **Compare A/B**: the player keeps the position when you switch.
- **Presets**, at the top of the composition, saves the description and the musical settings. **Bookmarks** mark points of a song to return to, or to regenerate from.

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

## Mastering

**Mastering**, in the details of a finished song, brings it to the right loudness for listening and polishes its tone. The song itself never changes: the master is one more file, one per song.

1. Open the song, unfold **Mastering** and press **Create the master**.
2. Choose a **character**: Neutral (loudness and limiter only), Clean, Warm, Bright, Punchy or Vocal forward.
3. Choose the **loudness**: −16, −14, −12, −10 or −9 LUFS. Streaming services bring everything to about −14 LUFS, so louder than that does not sound louder there, only more compressed.
4. **Fine tuning** holds lows and highs (±4 dB), the compression, the stereo width and the peak ceiling (−2, −1 or −0.5 dB true peak).
5. Press **Create the master**. The window shows loudness, true peak and loudness range before and after, says how much the limiter had to work, and plays the original and the master from the same point. **Compare at equal loudness** turns the louder one down by the measured difference, so that you judge the tone and not the volume.

The master can be downloaded as MP3, FLAC or WAV, with the same tags as the song's exports. It is made on your computer by FFmpeg (tone, gentle compressor, gain, then a limiter that works at four times the sample rate) and measured with FFmpeg's EBU R128 meter; the studio makes up to three passes, correcting the gain after each, to land within 0.3 LU of the loudness asked for; when the limiter cannot give more, the window says so. Masters live in `app/data/masters`.

## The waveform of a song

The details of a finished song show its waveform: how loud it is along its length. Click a point to listen from there; the arrow keys move by five seconds. When the song can be regenerated from a point, **Regenerate from …** under the waveform fills in the cut at the position of the cursor; **Regenerate** is still yours to press.

## Separate tracks (stems)

**Separate tracks (stems)**, in the details of a finished song, splits it into separate tracks. At the top of the window you choose the model (the choice is kept):

- **Demucs · 4 tracks**: vocals, drums, bass and all the other instruments together. On the processor. MIT licence.
- **DeFormer · 12 instruments**: vocals, drums, bass, electric guitar, acoustic guitar, piano, keys and synths, strings, winds, pitched percussion, sitar and effects, plus **the rest** (what none of the twelve takes, so that all the tracks add up to the song). On the graphics card. **CC BY-NC 4.0: the tracks are for non-commercial use only.** See [DeFormer](#deformer) below.

With Demucs:

1. The first time, press **Download Demucs**. The studio downloads three files into `app/.engine/stems` (about 84 MB): two small Python packages from PyPI and the `htdemucs` model from Meta's servers. Each file is checked against a SHA-256 written in the studio's code. [Demucs](https://github.com/adefossez/demucs) is MIT-licensed.
2. Press **Separate the tracks**. On the development machine a 3-minute song takes about a minute; you can close the window, the work goes on.
3. The window plays the four tracks together, each with its volume, **Solo** and **Mute**; **Without vocals** and **Vocals only** are one press away. Each track, and the instrumental (the song without the vocals), can be downloaded as MP3, FLAC or WAV.

Demucs runs with the engine's own Python, which already has PyTorch, and **on the processor**: the graphics card stays with the music engine. Nothing is installed into the engine's environment: the two packages are unpacked in the studio's folder and added to the import path only for that run. The separation is not perfect: a track can keep a shadow of the others. The stems of a song take about 110 MB for three minutes and live in `app/data/stems`; **Delete the tracks** removes them. It needs FFmpeg and an engine that has been started at least once.

### DeFormer

[DeFormer](https://github.com/facebookresearch/DeFormer) is Meta FAIR's separator; its model is [`facebook/DeFormer`](https://huggingface.co/facebook/DeFormer) on Hugging Face. Code and model are licensed **CC BY-NC 4.0**: the tracks it makes are for non-commercial use only.

- **Install** downloads it on computers with an NVIDIA card (`node stems.mjs --download deformer`); elsewhere, or if that failed, **Download DeFormer** in the window does the same. It is the code that separates (eight files from a fixed commit of the authors' repository, without the training code) and the `deformer_m.pt` model (610 MB), into `app/.engine/deformer`, each file checked against a SHA-256 written in `app/stems.mjs`. The model is opened with PyTorch's restricted loader (`weights_only`).
- It runs with the engine's Python **on the graphics card** (`app/deformer_stems.py`) and runs at full speed with about **15.5 GB free**. With less it decodes two instruments at a time, or one, and takes longer, with the same result: it needs at least **10 GB free** (a 12 GB card). It picks the group from the free memory at the start, and if the memory runs out halfway it does that piece again with fewer instruments at a time. These thresholds are estimates: the full-speed figure (13.8 GB at most) was measured on an RTX 4090, the others were not. When the engine holds the memory needed for full speed, the studio **turns the engine off**, separates, and **turns it back on by itself**, also when the separation fails or is cancelled. It does not start while a song is being generated or waits in the queue, while Lucere AFV1 Trainer is training, or while a cover is being listened to; meanwhile **Reload model** and the cover listening wait.
- On the development machine (RTX 4090) it takes about 1.75 seconds per second of music: 7 min 13 s for a song of 4:08, at most 13.8 GB of graphics memory.
- Tracks that are almost empty (more than 35 dB below the song) are hidden; **Show the … almost empty tracks too** shows them. The instrumental is everything but the vocals, the rest included. If a separated track goes over full scale (a drum hit on its own can), all the tracks are turned down by the same amount and the window says so.
- The authors call it weak on pitched percussion and effects.

Two changes to the way the authors' code runs, made in the studio's own script without touching their files: in the attention, two tensors arrive in 32 bits and one in 16, which makes PyTorch fall back to its slow kernel, so all three are brought to 16 bits; and the decoder, which the authors run on the twelve instruments at once (about 25 GB for one 4-second window, more than a 24 GB card holds), runs on four instruments at a time (it treats each instrument on its own). Measured on 4 seconds of a song: the tracks with 16-bit and 32-bit attention differ by more than 190 dB below the signal, and decoding four or one at a time gives the same result. The authors' twelve-at-once decoder could not be compared, because it does not fit in the card's memory.

## Writing help and simple mode

If you use [Ollama](https://ollama.com/) on the same computer, the studio can ask one of **your** models for the words. Nothing is installed or downloaded for this, and no key is needed: the studio only talks to an Ollama at a loopback address (`http://127.0.0.1:11434` by default), and the whole part stays hidden when it is not there.

- Write a few words in **Your idea** at the top of the composition, then **✎ Write from the idea** under the description or above the lyrics. The model writes into the box while you watch; **Stop** interrupts it and **Undo what it wrote** puts back what was there.
- **Tidy up the lyrics** keeps your words and adds the section tags, breaks over-long lines and repeats the chorus word for word.
- **Simple** (next to **Full**) leaves only the idea, the song type, the length and the number of variations: **Create song** has the model write title, description and lyrics and sends the song straight to the engine.

Press the button with the gear to choose the model and where it runs. **On the processor** (the default) is slower, but leaves the graphics card to the music engine; **Ollama decides** is faster when the card has room, but a second model on a card that already holds the engine can make a song fail. Models that Ollama runs on its own servers are marked: with those, the idea and the lyrics leave your computer.

The model is told how ACE Music wants its two texts: the description in English, in a few sentences, without the name of any artist, band or song; the lyrics with the section tags, lines of similar length, and original words only. What it writes is a draft: read it before you generate. How good it is depends on the model you chose. The settings are kept in `app/data/writer.json`.

## Song cards and the song sheet (PDF)

- In the library every song is a **card** with a cover: its project's cover, if the project has one, otherwise two colours taken from the song (always the same) with the first letter of the title. Under the title, marks say what the song already has: **Master**, **Stems**.
- The **versions** of a song share one card: a retake from a point and the songs generated together (2, 3 or 4 at a time). The most recent is on top, or the one chosen as the project's reference; **N more versions** opens and closes the others. The player's previous/next buttons follow the order shown.
- The studio records which song a version comes from when it makes it (table `versions` in `app/data/studio.sqlite`), because the engine does not keep the origin of a retake: songs made before this feature stay separate cards. `POST /api/sessions` also accepts `version_of` (the id of the song the new one belongs with).
- **Song sheet (PDF)**, among the download buttons in a song's details, makes one file with the title, length, BPM, key and seed, the description, the lyrics (section names in bold, in two columns when long) and the **score on staves**: one staff for the voice and one for the instrument, with clef, key signature, metre, chords and section names. If the score box holds an edited text, the PDF uses that.
- Next to the button you choose whether to write **note names** on the score: "Do Re Mi" puts its name under every note (Sib, Fa#…) and writes the chords (Sib/Re, Dom7) and the key in Do Re Mi too; "C D E" writes the names with letters. A tied note is named once. The choice is remembered.
- The PDF is made in the page, with no external program (`app/public/songpdf.js`, `sheet.js`, `score.js`). Limits: the score is a plain, readable notation, not a publisher's engraving (no tuplets; a change of key shows the new signature only); characters outside the Latin alphabet (Japanese, Cyrillic…) come out as "?", because the PDF's standard fonts are used.

## The score editor

Flash writes a score before it writes the audio: the melody of the voice, the one of the main instrument and the chords. In the details of a song made with a score, **Score** draws it as a piano roll; **Open the editor** lets you change it.

- Click an empty spot to write a note, drag it to move it, drag its right edge to change its length, double-click or Delete to remove it. The chords row is written by hand (C, Am7, F#m, C/E…). You can transpose everything, change the tempo, add or remove bars, undo and redo.
- **Listen to the score** plays the written notes with a plain sound made by the browser. **Export MIDI** saves them for another program.
- **Regenerate with this score** makes a new version of the song; the old one stays as it is. **Use in the composition** takes the score to the form on the left.

Flash follows the key, the chords and slow melodies; on fast notes it is less exact. The cursor on the song is a guide, not a metronome: in the audio a note can come a little before or after its place in the score.

## Cover

**Cover**, at the top, plays an existing song in another style: same words, same tune, new sound. It starts from an audio file (20 seconds to 10 minutes) or, with **Make a cover** in a song's details, from a song of the library.

Flash cannot listen to a recording. So the studio does what a musician would: it writes down the words and the score of the song, and gives Flash those two things together with a description of the new style. The sound and the voice of the original are not copied, and they do not reach the engine.

1. **The song.** Choose the audio file and press **Open the song**, then have it listened to. One model writes the lyrics, another the score.
2. **Check lyrics and score.** This is where a cover is won or lost: a word heard wrong will be sung wrong. Correct the lyrics in the box and the score in the editor; **Write them by listening** writes the lyrics again from scratch. You can also move everything by semitones, or only the voice by an octave.
3. **Describe the new style.** Only how the cover should sound: genre, voice, instruments, mood. **Describe the original** has a third model write, in English, how the song you started from sounds. It is a start to change, not a description to keep: left as it is, the cover will try to sound like the original, and the window reminds you. Tempo and key come from the score. The LoRAs in use apply as always.
4. **Generate the cover.** It goes to the library as a new song.

**What it needs.** Three models listen. The studio downloads none of them: it uses those it finds on the computer.

| Model | What it writes | Where it can be |
|---|---|---|
| ACE-Step Transcriber | the lyrics | in the trainer, or in a folder you name |
| ACE-Step Captioner | a description of how the song sounds | in the trainer, or in a folder you name |
| SheetSage2-Refined | the score | in the trainer only |

The simplest place is [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer), which has all three: its Setup page downloads them (the transcriber is 6.2 GB, the captioner the same, the score writer 3 GB). The studio looks for a folder with the trainer's name next to its own and up to three levels above, and where your LoRA folder points; the `LUCERE_TRAINER_DIR` variable can name it too.

**Models that listen**, at the bottom of the window, shows what was found and lets you name another folder: another trainer, or a folder with the transcriber and the captioner in GGUF format, each with its `mmproj` file (subfolders are searched too, three levels down). They are published as [`Esty/acestep-transcriber-GGUF`](https://huggingface.co/Esty/acestep-transcriber-GGUF) and [`dernet/acestep-captioner-GGUF`](https://huggingface.co/dernet/acestep-captioner-GGUF). The full `safetensors` versions do not work here.

The two run in llama.cpp's `llama-server`. The studio prefers the trainer's (Windows), which has three corrections to the way audio is read. An ordinary llama.cpp works, and the studio uses it, with a warning, when there is no other; but in our trial with build `b12977` it got many words wrong and described a ballad for piano and cello as electronic music. The program it finds in a folder is run, so name only folders you trust.

**A stray "n" in the lyrics.** On some songs the transcriber writes the letter "n" at the start of a line where a new line should begin, so that whole verses come out on one long line. The studio notices (at least three such letters, on long lines), gives the model its own answer back up to the first one with a real line break in its place, and lets it go on from there. In our trial on nine Italian songs four came out like that; with this correction all four were split into lines with no stray letter left, and the other five came out as before.

A song made by the studio with a score needs no listening. FFmpeg is needed too.

**The graphics card.** Lyrics and description need about 8.5 GB of video memory each, one after the other, and the score about 6.5 GB; on cards with less memory a part of the first two stays in the computer's memory. When the music engine leaves too little, the studio stops it for the listening and starts it again by itself afterwards. It does not do this while a song is being made.

**What was measured**, on one RTX 4090. Listening to a one-minute song took 17 seconds and to one of four and a half minutes 27, plus about a minute to start the engine again. In the first cover we compared with its original, the tune kept to the original in 41 to 44 bars out of 44. That is one song: how close a cover stays depends on how well the song was heard, and fast or very ornamented melodies come out less exact.

**Rights and licences.** Publishing a cover of a song that is not yours needs the permission of whoever holds its rights. The weights of the score writer, *SheetSage2-Refined*, are released under **CC BY-NC 4.0**: non-commercial use only.

Covers live in `app/data/covers`, each with its own copy of the recording; **Delete** in the list removes them.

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
| `GET /studio/master` | The mastering choices (`presets`, `loudness`, `ceilings`, `defaults`), whether FFmpeg is there (`available`) and the `ids` of the songs that have a master |
| `GET /studio/master/ID` | `master`: the settings and the measures before and after, or `null` |
| `POST /studio/master/ID` | Makes the master of a song (header `X-Studio: master`; JSON body with `preset`, `loudness`, `ceiling`, `compression`, `bass`, `treble`, `width`, all optional) |
| `POST /studio/master/ID/remove` | Deletes the master (header `X-Studio: master`) |
| `GET /studio/master/ID/audio` | The master as FLAC; with `?download=Name&format=mp3` (or `flac`, `wav`) as a download |
| `GET /studio/waveform/ID` | The waveform of a song: `seconds`, and `peaks` and `levels` from 0 to 255 for at most 1000 slices; `?master` for its master |
| `GET /studio/stems` | Whether stems can be made (`available`), the state of each model's download (`kits.demucs`, `kits.deformer`), the song being separated (`busy`), the track `names`, the `models` and the `ids` of the songs that have stems |
| `POST /studio/stems/kit?model=demucs` | Downloads a model (`demucs` or `deformer`) into the studio's folder (header `X-Studio: stems`); follow it with `GET /studio/stems` |
| `GET /studio/stems/ID` | The same state, plus `stems` (the facts of the song's stems with their `model` and the list of tracks in `stems`, or `null`) and `job` with its `model`, `stage` (`audio`, `engine`, `separating`, `engine-back`) and `progress` |
| `POST /studio/stems/ID?model=demucs` | Starts separating a song with `demucs` (the default) or `deformer` and answers at once (header `X-Studio: stems`) |
| `POST /studio/stems/cancel`, `POST /studio/stems/ID/remove` | Stops the separation; deletes the stems of a song |
| `GET /studio/stems/ID/vocals` | One stem as FLAC (Demucs: `vocals`, `drums`, `bass`, `other`; DeFormer: `drums`, `bass`, `vocals`, `piano`, `ac_guitar`, `e_guitar`, `wind`, `pitched_perc`, `keys`, `sitar`, `sfx`, `strings`, `rest`); with `?download=Name&format=mp3` as a download, where `instrumental` is the song without the vocals |
| `GET /studio/cover` | Covers: whether FFmpeg is there (`available`), the listening models found (`kit`), the cover being listened to (`busy`) and the list of `covers` |
| `POST /studio/cover?title=Name` | Opens a cover from the audio file sent as the body (header `X-Studio: cover`); answers with `cover` and its `id` |
| `POST /studio/cover/song/ID` | Opens a cover from a song of the library (JSON body with `title`, `lyrics`, `score`, `instrumental`) |
| `GET /studio/cover/COVER` | `cover`: lyrics, score, notes and choices; `job`: the stage of the listening; `error` |
| `POST /studio/cover/COVER/listen`, `POST /studio/cover/cancel` | Has the song listened to and answers at once: `{}` for the lyrics and the score that are missing, `{"steps":["lyrics","style","score"]}` to say what to write, also over what is there (`style` fills `caption`); stops the listening |
| `POST /studio/cover/folder` | Names the folder of the listening models: `{"folder":"D:\\Models"}`; an empty text goes back to the one the studio finds |
| `POST /studio/cover/COVER/save` | Keeps corrections: `lyrics`, `score`, `title`, `caption`, `instrumental`, `steps` (semitones, −12 to 12), `octave` (−1 to 1, the voice alone) |
| `POST /studio/cover/COVER/remove`, `GET /studio/cover/COVER/audio` | Deletes the cover; plays the original. The cover itself is an ordinary `POST /api/sessions` with `abc: true`, the `score`, the `lyrics` and the new `caption` |
| `GET /studio/writer` | The writing help: its `settings`, whether Ollama answers (`reachable`), its `models` and the `languages` offered |
| `POST /studio/writer/settings` | Saves `url`, `model` and `device` (`cpu` or `auto`) (header `X-Studio: writer`) |
| `POST /studio/writer/caption` | Has the model write the description (also `/lyrics`, `/fix`, `/song`; header `X-Studio: writer`; JSON body with `idea`, `language`, `duration`, `instrumental`, `title`, `caption`, `lyrics`). The answer is lines of JSON: `{"text": …}` while it writes, then `{"done": …}` or `{"error": …}` |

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

// Cover: send a recording, have it listened to, then generate it in another style
const studio = { "X-Studio": "cover" }, pause = () => new Promise(done => setTimeout(done, 2000));
let heard = await (await fetch(base + "/studio/cover?title=My%20song", {
  method: "POST", headers: { ...studio, "Content-Type": "application/octet-stream" }, body: file
})).json();
const one = base + "/studio/cover/" + heard.cover.id;
await fetch(one + "/listen", { method: "POST", headers: { ...studio, "Content-Type": "application/json" }, body: "{}" });
do { await pause(); heard = await (await fetch(one)).json(); } while (heard.busy);
if (heard.error) throw new Error(heard.error);
// the engine may have been stopped for the listening: wait until it is back
while ((await (await fetch(base + "/studio/status")).json()).readiness !== "ready") await pause();
await fetch(base + "/api/sessions", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ title: "My song (cover)", caption: "Dark synthwave, deep male vocal, analog bass",
    lyrics: heard.cover.lyrics, score: heard.cover.score, abc: true, duration: Math.round(heard.cover.seconds) })
});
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

# Cover: send a recording, have it listened to, then generate it in another style
import time
with open("song.flac", "rb") as source:
    request = Request(base + "/studio/cover?title=My%20song", data=source.read(), method="POST",
                      headers={"X-Studio": "cover", "Content-Type": "application/octet-stream"})
with urlopen(request) as response:
    cover = json.load(response)["cover"]["id"]
post(f"/studio/cover/{cover}/listen", {}, {"X-Studio": "cover"})
while True:
    time.sleep(2)
    with urlopen(f"{base}/studio/cover/{cover}") as response:
        heard = json.load(response)
    if heard["busy"]:
        continue
    if heard["error"]:
        raise RuntimeError(heard["error"])
    # the engine may have been stopped for the listening: wait until it is back
    with urlopen(base + "/studio/status") as response:
        if json.load(response)["readiness"] == "ready":
            break
song = heard["cover"]
post("/api/sessions", {"title": "My song (cover)", "caption": "Dark synthwave, deep male vocal, analog bass",
                       "lyrics": song["lyrics"], "score": song["score"], "abc": True, "duration": round(song["seconds"])})
```

### Curl

```bash
curl http://127.0.0.1:8780/studio/status
curl -H "Content-Type: application/json" -d '{"caption":"Instrumental cinematic strings","duration":30}' http://127.0.0.1:8780/api/sessions
curl http://127.0.0.1:8780/api/sessions/ID/flac -o song.flac

# convert an audio file: send it, then fetch the result with the id of the answer
curl -X POST -H "X-Studio: convert" -H "Content-Type: application/octet-stream" --data-binary @song.flac "http://127.0.0.1:8780/studio/convert?format=mp3&quality=320"
curl "http://127.0.0.1:8780/studio/convert?get=ID" -o song.mp3

# master a song at -14 LUFS with the Clean character, then download the master as MP3
curl -X POST -H "X-Studio: master" -H "Content-Type: application/json" -d '{"preset":"clean","loudness":-14}' http://127.0.0.1:8780/studio/master/ID
curl "http://127.0.0.1:8780/studio/master/ID/audio?download=Song&format=mp3" -o song-master.mp3

# stems: download Demucs once, start the separation, follow it, then download the instrumental
curl -X POST -H "X-Studio: stems" http://127.0.0.1:8780/studio/stems/kit
curl -X POST -H "X-Studio: stems" http://127.0.0.1:8780/studio/stems/ID
curl http://127.0.0.1:8780/studio/stems/ID
curl "http://127.0.0.1:8780/studio/stems/ID/instrumental?download=Song&format=flac" -o song-instrumental.flac
# the same with DeFormer's twelve instruments (on the graphics card)
curl -X POST -H "X-Studio: stems" "http://127.0.0.1:8780/studio/stems/ID?model=deformer"

# cover: send a recording, have it listened to, read lyrics and score with the id of the answer
curl -X POST -H "X-Studio: cover" -H "Content-Type: application/octet-stream" --data-binary @song.flac "http://127.0.0.1:8780/studio/cover?title=My%20song"
curl -X POST -H "X-Studio: cover" -H "Content-Type: application/json" -d '{}' http://127.0.0.1:8780/studio/cover/COVER/listen
curl http://127.0.0.1:8780/studio/cover/COVER

# writing help: choose one of the models of your Ollama, then have it write lyrics from an idea
curl -X POST -H "X-Studio: writer" -H "Content-Type: application/json" -d '{"url":"http://127.0.0.1:11434","model":"NAME-OF-YOUR-MODEL","device":"cpu"}' http://127.0.0.1:8780/studio/writer/settings
curl -N -X POST -H "X-Studio: writer" -H "Content-Type: application/json" -d '{"idea":"a rock ballad about coming home","language":"English","duration":120}' http://127.0.0.1:8780/studio/writer/lyrics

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

The tests cover the LoRA merge (language model and DiT) on a small made-up model, the names of the LoRAs read from a folder and the reading of the trainer's diary, and check that every text exists in both languages. They also cover the reading, writing and transposing of scores, the covers (files, checks, the memory they need), the mastering settings, the waveform, the stems and the writing help, with a stand-in for Ollama. The ones that need FFmpeg, Demucs or DeFormer are skipped when those are missing. None starts the music engine or the listening models.

The choice of steps of a sound LoRA has its own check, run with the engine's Python on a small made-up model (no graphics card needed): `python -I tests/dit_lora_window_test.py` from `app`. At each call of the model it checks which weights are in place.

## Licence and responsible use

The code of this project is under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE) for credits.

The ACE Music V1 Flash engine and weights are not part of this project and have their own terms: the [ACE Music v1 Flash Community License](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE) allows commercial use within limits (above a revenue threshold, or to offer music generation as a service, a separate licence from its makers is needed). Read the agreement itself; this summary is not legal advice. A model with a LoRA merged in is a derivative of the model and falls under the same licence. Its acceptable-use rules apply to what you generate: among other things, do not imitate the voice of a real, identifiable singer without their consent, and train LoRAs only on music you have the right to use.
