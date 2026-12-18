# Changelog

All notable changes to Lucere Frequenza Studio. Dates are YYYY-MM-DD.

## 1.5.1 (2026-12-18)

### Changed
- **DeFormer on cards with less memory.** With less than about 15.5 GB free, DeFormer now decodes two instruments at a
  time, or one, instead of four: slower, with the same result. It picks the group from the free memory at the start,
  keeps PyTorch within that memory (so that running out raises an error instead of spilling into system memory, which
  on Windows makes a window take minutes), and if the memory runs out halfway it does that window again with half the
  group. It now needs at least 10 GB free, so a 12 GB card will do (it needed a 16 GB card). Below 15.5 GB free the
  studio still turns the engine off first, when the engine is the one holding the memory. A separation may now take
  up to three hours before it is stopped.

What was run for this version: `node --test`, and the separation script on the processor with a first window that
pretends to run out of memory. Not run: on a graphics card. The 10 GB and 12 GB thresholds are estimates, not
measured; four instruments at a time (13.8 GB at most) was measured on an RTX 4090 in 1.5.0.

## 1.5.0 (2026-12-18)

### Added
- **Separate tracks with DeFormer: twelve instruments.** The Separate tracks window now lets you choose the model:
  Demucs (four tracks, on the processor, as before) or [DeFormer](https://github.com/facebookresearch/DeFormer) by
  Meta FAIR, which splits the song into vocals, drums, bass, electric guitar, acoustic guitar, piano, keys and synths,
  strings, winds, pitched percussion, sitar and effects, plus "the rest", so that all the tracks add up to the song.
  DeFormer runs on the graphics card and needs about 15.5 GB free: when the engine holds that memory, the studio turns
  the engine off for the separation and back on by itself, also after an error or a cancel. It does not start while a
  song is being generated or queued, while the trainer is training or while a cover is being listened to. Code and
  model are licensed CC BY-NC 4.0: the tracks are for non-commercial use only. `deformer_stems.py`, `stems.mjs`.
- **Install downloads DeFormer** on computers with an NVIDIA card (about 582 MB: eight files from a fixed commit of
  the authors' code, without the training code, and the `deformer_m.pt` model from Hugging Face, each checked against a
  SHA-256). If that fails the installation goes on, and the window can download it later. The same download runs with
  `node stems.mjs --download deformer` (or `demucs`).
- Almost empty tracks (more than 35 dB below the song) are hidden behind **Show the … almost empty tracks too**.
- `GET /studio/stems` reports both downloads in `kits`, the track `names` and the `models`; `POST /studio/stems/kit` and
  `POST /studio/stems/ID` take `?model=demucs|deformer`; the job reports its `model` and `stage`.

### Changed
- DeFormer runs with two changes made in the studio's own script, without touching the authors' files: the attention
  gets its three tensors in the same 16-bit type (otherwise PyTorch falls back to its slow kernel), and the decoder works
  on four instruments at a time instead of twelve (twelve at once needs about 25 GB for a 4-second window). Measured on
  4 seconds of a song, the tracks with 16-bit and 32-bit attention differ by more than 190 dB below the signal.
- If a separated track goes over full scale, all the tracks are turned down by the same amount, and the window says so.

### Fixed
- **The instrumental download was wrong in its last second or so.** FFmpeg's `amix` filter, used to add the tracks
  together, gets the end of the file wrong; the tracks are now added with `amerge` and `pan`, and the instrumental is
  the exact sum of the tracks, sample by sample (tested).

What was run for this version, on Windows 11 with an RTX 4090: DeFormer on a whole song of 4:08 (7 min 13 s, at most
13.8 GB of graphics memory) and on a 30-second clip from the window, with the engine turned off and back on by a
stand-in; the download from scratch and the repair of damaged files; the window in English and in Italian, with
thirteen tracks playing together, the almost empty tracks shown and hidden, and the instrumental downloaded and checked
against the sum of the tracks; the refusals (card too small, not enough free memory, a song being generated, a
training); `node --test`. Not run: with the real engine on during a separation, on other graphics cards, a real
Pinokio installation from scratch, and listening tests of the separated tracks.

## 1.4.1 (2026-12-17)

### Fixed
- **A stray "n" in transcribed lyrics.** On some songs the transcriber writes the letter "n" at the start of a line in
  place of a line break, so that whole verses come out on one long line. When that happens (at least three such
  letters, on long lines) it is given its own answer back up to the first stray letter, with a real line break there,
  and goes on from there; if it gets stuck instead, the stray letters themselves become line breaks (`listener.mjs`).
- The Italian README now describes the Cover window of 1.4.0: the description of the original, the three listening
  models and where they can be, and the `/studio/cover/folder` route.

What was run for this version, on Windows 11 with an RTX 4090: lyrics of nine Italian songs with the real transcriber
(four had come out with the stray letter; all four came out split into lines, the other five as before), and a full
listening (lyrics, description and score) of one song of 3:23 on a separate instance; `node --test`.

## 1.4.0 (2026-12-16)

### Added
- **Cover: the description of the original.** Describe the original, next to the description, has the ACE-Step
  Captioner write how the song you start from sounds, as a start to change into the new style. The window reminds
  you while the description is still that one. Write them by listening does the same for the lyrics, also over
  lyrics that are already there. `POST /studio/cover/COVER/listen` takes `{"steps":["lyrics","style","score"]}`.
- **Cover: the models can be in any folder.** Models that listen, at the bottom of the window, shows which models
  were found and where, and takes the folder of another trainer or one with the transcriber and the captioner in
  GGUF format. `POST /studio/cover/folder`.

### Changed
- The studio runs the transcriber and the captioner itself, in llama.cpp's `llama-server` (`listener.mjs`), without
  the trainer's Python. Lyrics and description no longer need the trainer; the score still does. The trainer's
  `llama-server`, which has corrections to the way audio is read, is preferred; with an ordinary one the studio warns
  that the texts are less exact.

What was run for this version, on Windows 11: lyrics and description of a one-minute song with the real models, on the
processor (about half a minute each), stopping a listening, choosing folders, the window in English and in Italian at
375 and 1100 pixels. Not run: the two models on the graphics card from this new code; the score step only with a
stand-in for the trainer.

## 1.3.0 (2026-12-16)

### Added
- **Cover.** The same song in another style: the studio has a recording listened to, shows the lyrics and the score it
  heard for you to correct, and has Flash play them with a new description. From an audio file (20 seconds to 10
  minutes) or from a song of the library; everything can be moved by semitones, the voice alone by an octave. The
  listening uses the transcriber and the score writer of Lucere AFV1 Trainer, which has to be on the same computer
  (`LUCERE_TRAINER_DIR` names its folder when the studio does not find it); without it the window says what is
  missing. When video memory is short the engine is stopped for the listening and started again by itself. Routes
  under `/studio/cover`. The score writer's weights are CC BY-NC 4.0 (non-commercial).
- **Score editor.** The score of a song is drawn as a piano roll in its details, and can be edited: notes of the voice
  and of the instrument, chords, tempo, key, number of bars, undo and redo, a plain playback in the browser, MIDI
  export, and Regenerate with this score, which makes a new version.
- **Mastering.** In the details of a finished song, Mastering brings it to a chosen loudness (−16 to −9 LUFS) with a
  tone character (Neutral, Clean, Warm, Bright, Punchy, Vocal forward), optional lows, highs, compression and stereo
  width, and a limiter under a true-peak ceiling. FFmpeg does the work and measures loudness, true peak and range
  before and after; the window compares the original and the master by ear at equal loudness. One master per song,
  downloadable as MP3, FLAC or WAV; the song itself is never changed. Routes under `/studio/master`.
- **The waveform of a song** in its details: click to listen from a point, and Regenerate from … prepares the cut at
  the cursor. `GET /studio/waveform/ID`.
- **Separate tracks (stems).** A finished song can be split into vocals, drums, bass and other instruments with
  Demucs (MIT). The studio downloads Demucs once into `app/.engine/stems` (about 84 MB, each file checked against
  its SHA-256) and runs it with the engine's Python on the processor, without installing anything into the engine's
  environment. The window plays the four tracks together with volume, Solo and Mute, and downloads each track or
  the instrumental. Routes under `/studio/stems`.
- **Writing help and simple mode.** With an Ollama on the same computer, one of your own models writes the music
  description, the lyrics, a tidy-up of your lyrics, or, in Simple mode, a whole song from one idea, which then goes
  straight to the engine. The studio talks only to a loopback address, needs no key and downloads nothing; by
  default the model is kept on the processor. Hidden when Ollama is not used. Routes under `/studio/writer`.

- **Song cards.** Every song in the library is a card with a cover (its project's cover, or two colours taken from
  the song with the first letter of its title) and marks for what it already has (Master, Stems). The versions of
  a song (a retake, the songs of one batch) share a card and open under it; previous/next follow the order shown.
  The studio records the origin of a version when it makes it (table `versions`; `POST /api/sessions` accepts
  `version_of`), so songs made before stay separate cards.
- **Song sheet (PDF).** A button in a song's details makes one PDF with title, length, BPM, key, seed, description,
  lyrics and the score on staves (voice and instrument, clef, key signature, metre, chords, sections). Optionally
  the name of every note is written under it, as Do Re Mi (chords and key too) or as C D E. Made in the page with
  no library: `songpdf.js` writes the PDF, `sheet.js` draws the staves, `score.js` reads Flash's ABC score.
  Characters outside the Latin alphabet come out as "?".

### Changed
- **The page was laid out again.** Three columns that scroll on their own (composition, songs, details of the chosen
  song) instead of one long page; Generate and the player always in view; Studio, Writing and Listening choose what
  to see; on a phone, one thing at a time. Presets and downloads are menus, and the parts of a song's details are
  grouped and folded.
- `node --test` also covers scores, covers, mastering, waveform, stems and the writing help.

What was run in this edition, on one computer (Windows 11, RTX 4090, engine 0.2.0): a song, its listening, its cover
with corrected lyrics, the PDF and the downloads, with the real engine and models; mastering, stems, the waveform and
the score editor on ready-made audio; the page in English and in Italian from 375 to 1600 pixels wide. The writing
help was run against a stand-in for Ollama only.

### Fixed
- **"Engine error" with two studios, or two engine versions, on one computer.** For LoRAs loaded while the engine
  runs, and for separating tracks, the studio used the most recent Python environment of the engine it found. With
  another copy of the studio whose newer engine was still installing, that was an unfinished environment of another
  engine: the engine then failed at start with `The C++ backend needs ...gguf`. The studio now takes only a finished
  environment made for its own engine's version.

## 1.2.0 (2026-12-14)

### Added
- **A sound LoRA in a part of the steps only** (experimental). In the Sound card of the LoRA window, **Steps it acts
  in** makes a run-time DiT LoRA work in some of the 15 solver steps: All, Start only (1–8), End only (9–15), or
  your own first and last step. Outside the chosen steps the original DiT plays: the plugin keeps the original
  values of the changed matrices in video memory too (about 2.5 GB more) and swaps the two sets between steps.
  `POST /studio/adapters?dit` takes `first` and `last`; `GET /studio/adapters` returns `ditSteps`. Measured on a
  24 GB card with the same notes and the same noise: the LoRA's imprint is made almost entirely in the first steps
  (see the README). Not available in low-VRAM mode, with a compiled DiT or with a merged copy.
- **DiT LoRAs are applied while the engine runs**, like the language-model ones: Apply now puts a DiT LoRA, another
  strength or the original DiT in use from the next song, with no restart and no 6 GB copy of the `dit` folder. The
  engine's audio worker is started in the studio's layered Python environment (`serve --audio-python`), where a new
  plugin, `app/lora-runtime/frequenza_dit_lora.py`, sets the DiT's weights in memory to the original ones plus the
  chosen LoRA, always starting again from `dit/weights.safetensors`. Checked on the processor (the weights equal a
  merged copy bit for bit, and the original ones after going back) and on the graphics card (the same seed three
  times: original, LoRA, original again; the first and the third song identical sample for sample, no slowdown).
  The merged copy is still built in the engine's low-VRAM mode or with a compiled DiT; a DiT choice saved as a copy
  moves to run-time loading at the next normal start and the copy is deleted.
- **A new LoRA window.** The Load LoRA button is now **LoRA** and says how many LoRAs are in use. The window has a
  card for the composition (language model) and one for the sound (DiT), each with its state, a **Training** list
  and a **Version** list. For the runs folder of Lucere AFV1 Trainer the versions show their epoch, the stopped
  ones are marked, and the version with the lowest loss on the held-out songs is marked and proposed first; small
  labels show rank, size, trigger word, audio tokenizer and held-out loss. Where the LoRAs come from and how it
  works are folded away below the cards.
- `GET /studio/adapters` also returns `ditLive`, `ditRuntime`, `ditProblem`, and for each LoRA read from a training
  folder `epoch`, `tokenizer`, `held` and `best`; `POST /studio/adapters?dit` answers `live: true` when the DiT
  LoRA is already in use.
- **Free VRAM / Reload model**: a button next to the engine's state stops the engine the studio started, so that
  the graphics memory goes back to other programs, and starts it again when you want to generate. The page, the
  library, the projects and the LoRA choices stay as they are. `POST /studio/engine?unload` and `?reload`.
- **Convert audio**: a new window, next to the LoRA button, turns an audio file from your computer into MP3, FLAC, WAV,
  M4A (AAC), OGG Vorbis or Opus, at the quality you choose. FFmpeg does it on your computer; tags are kept, and
  the cover picture too in MP3 and FLAC. It works without the engine. `GET` and `POST /studio/convert`.
- **LoRA for the DiT (experimental)**: the LoRA window has a second card for the DiT LoRAs made by the DiT
  training of Lucere AFV1 Trainer (metadata `target: dit`). It can be used together with a LoRA on the language
  model.
- `POST /studio/adapters?dit` chooses the DiT LoRA; `GET /studio/adapters` also returns `dit` and the `kind` of
  every LoRA.

### Fixed
- **"Apply now" on a freshly installed or updated engine.** The first time its LoRA code runs, the engine builds a
  small helper with the C compiler it ships, and looked for that compiler inside the studio's layered Python
  environment, where it is not. The language model then failed to load ("Failed to find C compiler") and the
  studio fell back to a merged copy of the model for good. The plugin now points the engine at its own compiler.
  If the studio already gave up on your computer, delete `app/data/lora-runtime/refused.json` and start it again.

## 1.1.0 (2026-12-13)

### Added
- **Apply now**: a LoRA on the language model is in use from the next song, with no engine restart and no 4 GB
  merged copy of the model. The same goes for a change of strength, another LoRA, or a return to the base model.
  The studio starts the engine with a small Python environment layered on the engine's own, which adds one vLLM
  plugin (`app/lora-runtime/frequenza_lora.py`); no file of the engine is changed.
- **Folder of your LoRAs** in the Load LoRA window: the LoRAs in a folder of yours (for example the runs folder of
  Lucere AFV1 Trainer) and up to three levels below it are listed and used where they are, without importing them.
- `POST /studio/adapters?folder` sets that folder; `GET /studio/adapters` also returns `folder`, `live`, `maxRank`
  and `problem`; the answer to a choice says `"live": true` when it was applied at once.

### Changed
- A change of LoRA is refused while a song is being made or is waiting in the queue (HTTP 409), so that one song
  is never made with two models.
- The merged copy of the model is now the fallback, used for a LoRA above rank 64, for an engine that does not run
  the BF16 model, and when the language model does not load with the plugin. In that last case the studio starts
  the engine again without it and remembers this for that engine version
  (`app/data/lora-runtime/refused.json`).
- With run-time loading on, the base model rounds its numbers slightly differently: a seed noted with 1.0.0 may
  give a different song.
- The texts about restarting the engine say one to three minutes: a start on a merged copy took about two and a
  half minutes on the test machine, against about one on the base model.

## 1.0.0 (2026-12-13)

- First release: a local studio for ACE Music V1 Flash with projects, presets, bookmarks, A/B comparison, tagged
  exports and Load LoRA (the LoRA merged into a copy of the language model), in English and Italian.
- README: the summary of the model licence corrected.
