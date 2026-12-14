// Interface language: English by default, Italian on request (kept in the browser).
// Fixed texts are written in English in index.html and carry a data-i18n key; the Italian table
// below translates them. Texts built in JavaScript have an entry in both tables.

const en = {
  'status.queued': 'Queued', 'status.running': 'Generating', 'status.pausing': 'Pausing', 'status.paused': 'Paused',
  'status.stopped': 'Stopped early', 'status.complete': 'Complete', 'status.failed': 'Error',
  'error.request': 'Request failed (HTTP {0}).',
  'meter': '{0} lines · {1} sections',
  'health.unreachable': 'The studio cannot reach the engine.',
  'engine.ready': 'Engine ready', 'engine.warming': 'Engine loading', 'engine.cold': 'Engine idle',
  'engine.failed': 'Engine error', 'engine.offline': 'Engine not running', 'engine.unknown': 'Engine unavailable',
  'engine.unloaded': 'Model unloaded · VRAM free',
  'memory.free': 'Free VRAM', 'memory.reload': 'Reload model',
  'memory.free.title': 'Stops the engine and frees the memory of the graphics card for other programs. Songs, projects and LoRA choices stay.',
  'memory.reload.title': 'Starts the engine again and loads the model: one to three minutes.',
  'memory.confirm': 'The engine stops and the memory of the graphics card is freed. To generate again press Reload model (one to three minutes). Continue?',
  'memory.confirm.busy': 'A song is being made or is waiting: stopping the engine now interrupts it. Free the graphics memory anyway?',
  'memory.freeing': 'Freeing…', 'memory.starting': 'Starting…',
  'queue.one': '{0} song in progress', 'queue.many': '{0} songs in progress', 'queue.idle': 'Generations and saved songs',
  'loaded.one': '{0} song loaded', 'loaded.many': '{0} songs loaded',
  'empty.unloaded': 'The model is unloaded',
  'empty.warming': 'The engine is starting', 'empty.offline': 'The studio is open', 'empty.search': 'No song found',
  'empty.liked': 'No favourites', 'empty.none': 'Your collection is empty',
  'empty.copy.offline': 'The library will be available once the engine is connected.',
  'empty.copy.search': 'Try another search.',
  'empty.copy.liked': 'Use the heart next to a track to find it here.',
  'empty.copy.none': 'The tracks you generate will appear here.',
  'untitled': 'Untitled', 'chosen': 'Chosen version',
  'like.remove': 'Remove from favourites: {0}', 'like.add': 'Add to favourites: {0}',
  'meta.length': 'Length', 'meta.key': 'Key',
  'audio.available': '{0} of audio available',
  'favourite.on': '♥ Favourite', 'favourite.off': '♡ Favourite',
  'download.aria': 'Download {0} as {1}',
  'error.generation': 'The generation ended with an error.',
  'stage.plan': 'Planning', 'stage.abc': 'Writing the score', 'stage.music': 'Composing the music',
  'form.caption': 'Write a music description.',
  'form.lyrics': 'Enter the lyrics of the song, or choose Instrumental.',
  'form.sending': 'Sending the composition…',
  'form.no-session': 'The engine did not return a session.',
  'form.sent.one': 'Song sent to the queue.', 'form.sent.many': '{0} songs sent to the queue.',
  'player.none': 'No song selected', 'player.select': 'Select a song from the library',
  'player.live': 'Live preview', 'player.waiting': 'Waiting for audio', 'player.preview': 'Preview while generating',
  'player.pause': 'Pause the player', 'player.play': 'Play',
  'error.preview': 'Audio preview not available.',
  'error.range': 'The engine returned an incomplete audio range.',
  'error.audio': 'This audio file cannot be played. Try downloading another format.',
  'copy': 'Copy', 'copied': 'Copied',
  
  
  'lora.base': 'base model', 
  
  'lora.busy': 'Preparing…', 'lora.error': 'LoRA error',
  'lora.trigger.on': 'Trigger word added by itself, from now on.',
  'lora.trigger.off': 'Trigger word no longer added, from now on.',
  'lora.file': 'Choose a .safetensors LoRA file of at most 700 MB.',
  'lora.importing': 'Importing…',
  'lora.preparing': 'Preparing… Wait before you restart.',
  'lora.saved': 'Choice saved. When the generations are finished, restart the studio.',
  'lora.confirm': 'The engine restarts with the new choice: generations in progress stop, and it takes one to three minutes before it is ready again. Continue?',
  'lora.merging': 'Building the model with the LoRA…',
  'lora.restarting': 'Restarting the engine…',
  'lora.done': 'The engine is restarting with {0}. You can close this window: the state at the top says when it is ready.',
  'lora.apply': 'Apply and restart the engine', 'lora.apply.now': 'Apply now',
  
  'lora.applying': 'Applying…',
  'lora.applied.now': 'In use from now on: {0}. It counts from the next song, with no restart.',
  'lora.confirm.fallback': 'It could not be applied while the engine runs: the engine has to restart (one to three minutes; generations in progress stop). Restart now?',
  'lora.saved.next': 'Choice saved for the next start.',
  'lora.problem': 'The chosen LoRA could not be loaded and the base model is playing: {0}',
  'convert.format.mp3': 'MP3', 'convert.format.flac': 'FLAC (lossless)', 'convert.format.wav': 'WAV (uncompressed)',
  'convert.format.m4a': 'M4A (AAC)', 'convert.format.ogg': 'OGG (Vorbis)', 'convert.format.opus': 'Opus',
  'convert.kbps': '{0} kbps', 'convert.bits': '{0} bit',
  'convert.choose': 'Choose a file first.',
  'convert.working': 'Converting… A long file can take a little while.',
  'convert.done': 'Done: {0}. The download starts by itself; if it does not,',
  'convert.save': 'save the file here.',
  'convert.error': 'The conversion failed.',
  'convert.ffmpeg': 'Converting audio needs FFmpeg on this computer, and the studio did not find it.',
  'lora.open': 'LoRA', 'lora.active.one': 'LoRA · {0} active', 'lora.active.many': 'LoRA · {0} active',
  'lora.note.on': 'LoRA in use: {0} · the trigger word "{1}" is added by itself at the start of the description.',
  'lora.note.off': 'LoRA in use: {0} · the trigger word "{1}" is not added: write it yourself if you want it.',
  'dit.note': 'Sound LoRA in use: {0}.',
  'lora.unavailable': 'LoRAs work when the studio starts the engine itself with the standard model folder (no --models, ACEMUSIC_MODELS or --ace-url).',
  'lora.state': 'In use: {0}', 'lora.state.next': ' · at the next start: {0}',
  'lora.run.none': 'None · base model', 'dit.run.none': 'None · original DiT',
  'lora.run.imported': 'Imported into the studio', 'lora.run.loose': 'Loose files in the folder',
  'lora.run.versions': ' · {0} versions', 'lora.run.files': ' · {0} files',
  'lora.epoch': 'Epoch {0}', 'lora.stopped': ' · stopped', 'lora.best': ' · best on held-out songs',
  'lora.kind.lm': 'Composition LoRA', 'lora.kind.dit': 'DiT LoRA',
  'lora.fact.rank': 'rank {0}', 'lora.fact.mb': '{0} MB',
  'lora.fact.trigger': 'trigger word “{0}”', 'lora.fact.trigger.title': 'Calls up the style of the LoRA when it is at the start of the description.',
  'lora.fact.tokenizer': 'tokenizer {0}', 'lora.fact.tokenizer.title': 'The audio tokenizer the trainer used for this training.',
  'lora.fact.held': 'held-out loss {0}', 'lora.fact.lowest': ' · the lowest',
  'lora.fact.held.title': 'Error on the songs the trainer keeps aside: lower is better. It only compares versions of the same training.',
  'lora.imported': 'Imported: it is already chosen above, under “Imported into the studio”. Set the strength and apply.',
  'lora.folder.read': 'Folder read: {0} LoRAs found. They are in the lists above, grouped by training.',
  'lora.folder.none': 'No folder: the lists show the imported LoRAs only.',
  'dit.saving': 'Saving the choice…',
  'dit.applied.now': 'In use from now on: {0}. It counts from the next song, with no restart and no copy of the model.',
  'dit.problem': 'The sound LoRA could not be loaded and the original DiT is playing: {0}',
  'dit.problem.steps': 'The chosen steps are not in use: the sound LoRA acts in every step. Usually there is not enough video memory to also keep the original weights. Detail: {0}',
  'dit.steps.all': 'all', 'dit.steps.range': 'steps {0}–{1} of {2}', 'dit.steps.one': 'step {0} only, of {1}', 'dit.steps.suffix': ' · steps {0}–{1}',
  'dit.base': 'original DiT', 
  
  'dit.merging': 'Building the DiT with the LoRA (about 6 GB): from a few seconds to a couple of minutes…',
  'ws.all': 'All songs', 'ws.choose-preset': 'Choose a preset', 'ws.no-project': 'No project',
  'ws.project.details': 'Project details', 'ws.project.new': 'New project',
  'ws.ffmpeg': 'FFmpeg is needed to embed the metadata in MP3 and FLAC.',
  'ws.cover.save': 'The cover could not be saved.',
  'ws.cover.type': 'Choose a PNG or a JPEG of at most 5 MiB.',
  'ws.project.saved': 'Project saved.', 'ws.draft.saved': 'Draft saved in the project.',
  'ws.preset.save': 'Save preset', 'ws.preset.update': 'Update preset',
  'ws.preset.saved': 'Preset saved.', 'ws.preset.removed': 'Preset removed.',
  'ws.mark.go': 'Go to the point', 'ws.mark.cut': 'Regenerate from here', 'ws.mark.remove': 'Remove',
  'ws.mark.remove.aria': 'Remove the bookmark {0}', 'ws.mark.add': 'Mark {0}',
  'ws.pick.remove': 'Remove choice', 'ws.pick.choose': 'Choose this version',
  'ws.tray.choose': 'Choose a track',
  'ws.play': 'Play', 'ws.pause': 'Pause',
  'ws.compare.error': 'Playback not available: {0}',
  'ws.assign.updated': 'Assignment updated.',
  'ws.pick.done': 'Version chosen for the project.', 'ws.pick.cleared': 'Choice removed.'
};

const it = {
  // index.html
  'nav.create': 'Crea', 'nav.library': 'Libreria', 'lang.label': 'Lingua',
  'engine.connecting': 'Connessione al motore',
  'intro.title': 'Scrivi la tua musica',
  'intro.sub': 'Parti da un’idea, ascolta le varianti e tieni le tracce che funzionano.',
  'project.aria': 'Progetti musicali', 'project.label': 'Progetto',
  'project.new': 'Nuovo progetto', 'project.details': 'Dettagli e copertina',
  'project.save-draft': 'Salva bozza', 'project.load-draft': 'Carica bozza',
  'view.aria': 'Vista dello studio', 'view.write': 'Scrittura', 'view.listen': 'Ascolto',
  'composer.title': 'Composizione', 'composer.clear': 'Azzera',
  'preset.summary': 'Preset personali', 'preset.saved': 'Preset salvati',
  'preset.load': 'Carica', 'preset.remove': 'Rimuovi', 'preset.name': 'Nome del preset',
  'mode.aria': 'Tipo di canzone', 'mode.song': '♪ Con testo', 'mode.instrumental': '≋ Strumentale',
  'title.label': 'Titolo del brano', 'title.placeholder': 'Facoltativo, es. Male in foto',
  'caption.label': 'Descrizione musicale',
  'caption.placeholder': 'Indie pop italiano, chitarre pulite, voce vicina e un ritornello che si apre…',
  'hints.aria': 'Spunti per la descrizione', 'hint.cinema': 'Cinematico',
  'lyrics.label': 'Testo', 'lyrics.template': 'Inserisci struttura', 'parts.aria': 'Inserisci sezione',
  'part.verse': '+ Strofa', 'part.chorus': '+ Ritornello', 'part.bridge': '+ Ponte', 'part.outro': '+ Finale',
  'lyrics.placeholder': '[Verse]\nScrivi il testo qui…\n\n[Chorus]',
  'duration.label': 'Durata', 'duration.auto': 'Automatica', 'duration.30': '30 secondi', 'duration.60': '1 minuto',
  'duration.120': '2 minuti', 'duration.180': '3 minuti', 'duration.300': '5 minuti', 'duration.600': '10 minuti',
  'duration.custom': 'Personalizzata', 'duration.seconds': 'Durata in secondi',
  'batch.label': 'Varianti', 'batch.1': '1 canzone', 'batch.2': '2 canzoni', 'batch.3': '3 canzoni', 'batch.4': '4 canzoni',
  'advanced.summary': 'Impostazioni avanzate', 'advanced.auto': 'Automatico',
  'advanced.key': 'Tonalità', 'advanced.key.placeholder': 'Es. A minor', 'advanced.random': 'Casuale',
  'advanced.beats': 'Battiti per misura', 'advanced.beats.auto': 'Automatici',
  'advanced.abc': 'Genera una partitura ABC', 'advanced.score': 'Partitura ABC da seguire', 'advanced.optional': 'Facoltativa',
  'advanced.streaming': 'Anteprima durante la generazione',
  'generate': 'Genera musica',
  'library.title': 'La tua musica', 'library.refresh': 'Aggiorna libreria',
  'filter.aria': 'Filtro libreria', 'filter.all': 'Tutte', 'filter.liked': 'Preferite',
  'search.aria': 'Cerca nella libreria', 'search.placeholder': 'Cerca un brano',
  'sort.aria': 'Ordina i brani caricati', 'sort.newest': 'Più recenti', 'sort.title': 'Titolo A–Z', 'sort.length': 'Più lunghi',
  'compare.open': 'Confronta A/B', 'compare.clear': 'Azzera',
  'example': 'Carica un esempio', 'tracks.aria': 'Brani in libreria', 'more': 'Mostra altri brani',
  'detail.close': 'Chiudi dettagli', 'detail.reuse': 'Riusa impostazioni', 'detail.pause': 'Metti in pausa',
  'detail.resume': 'Continua', 'detail.stop': 'Termina', 'downloads.aria': 'Scarica audio',
  'download.mp3': 'Scarica MP3', 'download.flac': 'Scarica FLAC', 'download.wav': 'Scarica WAV',
  'fold.project': 'Progetto e varianti', 'track.project': 'Progetto del brano',
  'track.assign': 'Assegna', 'compare.use-a': 'Usa come A', 'compare.use-b': 'Usa come B',
  'fold.bookmarks': 'Segnalibri', 'bookmark.note': 'Nota per il segnalibro',
  'bookmark.placeholder': 'Nota, es. entra la voce', 'bookmark.list': 'Punti contrassegnati',
  'fold.rename': 'Rinomina', 'rename.label': 'Nuovo titolo', 'save': 'Salva',
  'fold.retake': 'Rigenera da un punto', 'retake.keep': 'Mantieni i primi', 'retake.seconds': 'Secondi da mantenere',
  'retake.go': 'Rigenera',
  'fold.score': 'Partitura ABC', 'score.edit': 'Modifica la partitura', 'score.reuse': 'Usa nella composizione',
  'close': 'Chiudi', 'loader.strength': 'Intensità',
  'loader.auto-trigger': 'Aggiungi da solo la parola chiave all’inizio della descrizione',
  
  'loader.folder.read': 'Leggi questa cartella',
  'loader.prepare': 'Prepara per il prossimo avvio',
  'project.name': 'Nome del progetto', 'project.artist': 'Artista',
  'project.cover.alt': 'Copertina del progetto', 'project.cover.remove': 'Rimuovi copertina',
  'project.cover': 'Copertina per MP3 e FLAC', 'project.save': 'Salva progetto',
  'compare.title': 'Confronto A/B', 'compare.playing': 'Versione in ascolto', 'compare.position': 'Posizione del confronto',
  'player.aria': 'Lettore audio', 'player.previous': 'Brano precedente', 'player.next': 'Brano successivo',
  'player.seek': 'Posizione nel brano',
  // built in JavaScript
  'status.queued': 'In coda', 'status.running': 'In generazione', 'status.pausing': 'Pausa in corso', 'status.paused': 'In pausa',
  'status.stopped': 'Terminata in anticipo', 'status.complete': 'Completata', 'status.failed': 'Errore',
  'error.request': 'Richiesta non riuscita (HTTP {0}).',
  'meter': '{0} versi · {1} sezioni',
  'health.unreachable': 'Lo studio non riesce a raggiungere il motore.',
  'engine.ready': 'Motore pronto', 'engine.warming': 'Caricamento motore', 'engine.cold': 'Motore in attesa',
  'engine.failed': 'Errore del motore', 'engine.offline': 'Motore non attivo', 'engine.unknown': 'Motore non disponibile',
  'engine.unloaded': 'Modello scaricato · VRAM libera',
  'memory.free': 'Libera VRAM', 'memory.reload': 'Ricarica il modello',
  'memory.free.title': 'Spegne il motore e libera la memoria della scheda video per altri programmi. Brani, progetti e scelte dei LoRA restano.',
  'memory.reload.title': 'Riaccende il motore e ricarica il modello: da uno a tre minuti.',
  'memory.confirm': 'Il motore si spegne e la memoria della scheda video viene liberata. Per generare di nuovo premi Ricarica il modello (da uno a tre minuti). Continuare?',
  'memory.confirm.busy': 'Una canzone è in generazione o in coda: spegnere ora il motore la interrompe. Liberare lo stesso la memoria della scheda video?',
  'memory.freeing': 'Libero…', 'memory.starting': 'Avvio…',
  'queue.one': '{0} brano in lavorazione', 'queue.many': '{0} brani in lavorazione', 'queue.idle': 'Le generazioni e i brani salvati',
  'loaded.one': '{0} brano caricato', 'loaded.many': '{0} brani caricati',
  'empty.unloaded': 'Il modello è scaricato',
  'empty.warming': 'Il motore si sta avviando', 'empty.offline': 'Lo studio è aperto', 'empty.search': 'Nessun brano trovato',
  'empty.liked': 'Nessun preferito', 'empty.none': 'La tua raccolta è vuota',
  'empty.copy.offline': 'La libreria sarà disponibile dopo la connessione al motore.',
  'empty.copy.search': 'Prova un’altra ricerca.',
  'empty.copy.liked': 'Usa il cuore accanto a una traccia per ritrovarla qui.',
  'empty.copy.none': 'Le tracce che generi compariranno qui.',
  'untitled': 'Senza titolo', 'chosen': 'Versione scelta',
  'like.remove': 'Rimuovi dai preferiti: {0}', 'like.add': 'Aggiungi ai preferiti: {0}',
  'meta.length': 'Durata', 'meta.key': 'Tonalità',
  'audio.available': '{0} di audio disponibile',
  'favourite.on': '♥ Preferito', 'favourite.off': '♡ Preferito',
  'download.aria': 'Scarica {0} in {1}',
  'error.generation': 'Generazione terminata con errore.',
  'stage.plan': 'Pianificazione', 'stage.abc': 'Scrittura della partitura', 'stage.music': 'Composizione musicale',
  'form.caption': 'Scrivi una descrizione musicale.',
  'form.lyrics': 'Inserisci il testo della canzone oppure scegli Strumentale.',
  'form.sending': 'Invio della composizione…',
  'form.no-session': 'Il motore non ha restituito una sessione.',
  'form.sent.one': 'Canzone inviata alla coda.', 'form.sent.many': '{0} canzoni inviate alla coda.',
  'player.none': 'Nessun brano selezionato', 'player.select': 'Seleziona un brano dalla libreria',
  'player.live': 'Anteprima in diretta', 'player.waiting': 'In attesa di audio', 'player.preview': 'Anteprima durante la generazione',
  'player.pause': 'Metti in pausa il lettore', 'player.play': 'Riproduci',
  'error.preview': 'Anteprima audio non disponibile.',
  'error.range': 'Il motore ha restituito un intervallo audio incompleto.',
  'error.audio': 'Il file audio non è riproducibile. Prova a scaricare un altro formato.',
  'copy': 'Copia', 'copied': 'Copiata',
  
  
  'lora.base': 'modello base', 
  
  'lora.busy': 'Preparazione in corso…', 'lora.error': 'Errore LoRA',
  'lora.trigger.on': 'Parola chiave aggiunta da sola, da subito.',
  'lora.trigger.off': 'Parola chiave non più aggiunta, da subito.',
  'lora.file': 'Scegli un file LoRA .safetensors entro 700 MB.',
  'lora.importing': 'Importazione in corso…',
  'lora.preparing': 'Preparazione in corso… Attendi prima di riavviare.',
  'lora.saved': 'Scelta salvata. Quando le generazioni sono finite, riavvia lo studio.',
  'lora.confirm': 'Il motore viene riavviato con la nuova scelta: le generazioni in corso si interrompono e servono da uno a tre minuti perché torni pronto. Continuare?',
  'lora.merging': 'Preparo il modello con il LoRA…',
  'lora.restarting': 'Riavvio il motore…',
  'lora.done': 'Motore in riavvio con {0}. Puoi chiudere questa finestra: lo stato in alto dice quando è pronto.',
  'lora.apply': 'Applica e riavvia il motore', 'lora.apply.now': 'Applica subito',
  
  'lora.applying': 'Applico…',
  'lora.applied.now': 'In uso da subito: {0}. Vale dalla prossima canzone, senza riavvio.',
  'lora.confirm.fallback': 'Non è stato possibile applicarlo a motore acceso: serve riavviare il motore (da uno a tre minuti; le generazioni in corso si interrompono). Riavviare ora?',
  'lora.saved.next': 'Scelta salvata per il prossimo avvio.',
  'lora.problem': 'Il LoRA scelto non è stato caricato e suona il modello base: {0}',
  'convert.open': 'Converti audio', 'convert.title': 'Converti audio',
  'convert.about': 'Scegli un file audio dal tuo computer e il formato che vuoi: lo studio lo converte con FFmpeg e ti consegna il nuovo file da salvare. Niente esce dal tuo computer. I tag vengono conservati, e in MP3 e FLAC anche la copertina.',
  'convert.file': 'File audio', 'convert.format': 'Converti in', 'convert.quality': 'Qualità', 'convert.run': 'Converti',
  'convert.format.mp3': 'MP3', 'convert.format.flac': 'FLAC (senza perdita)', 'convert.format.wav': 'WAV (non compresso)',
  'convert.format.m4a': 'M4A (AAC)', 'convert.format.ogg': 'OGG (Vorbis)', 'convert.format.opus': 'Opus',
  'convert.kbps': '{0} kbps', 'convert.bits': '{0} bit',
  'convert.choose': 'Scegli prima un file.',
  'convert.working': 'Conversione in corso… Un file lungo può richiedere un po’.',
  'convert.done': 'Fatto: {0}. Il download parte da solo; se non parte,',
  'convert.save': 'salva il file da qui.',
  'convert.error': 'Conversione non riuscita.',
  'convert.ffmpeg': 'Per convertire l’audio serve FFmpeg su questo computer, e lo studio non l’ha trovato.',
  'lora.open': 'LoRA', 'lora.active.one': 'LoRA · {0} attivo', 'lora.active.many': 'LoRA · {0} attivi',
  'lora.note.on': 'LoRA in uso: {0} · la parola chiave "{1}" viene aggiunta da sola all’inizio della descrizione.',
  'lora.note.off': 'LoRA in uso: {0} · la parola chiave "{1}" non viene aggiunta: scrivila tu se la vuoi.',
  'dit.note': 'LoRA sul suono in uso: {0}.',
  'lora.unavailable': 'I LoRA funzionano quando è lo studio ad avviare il motore con la cartella standard dei modelli (senza --models, ACEMUSIC_MODELS o --ace-url).',
  'lora.state': 'In uso: {0}', 'lora.state.next': ' · al prossimo avvio: {0}',
  'lora.run.none': 'Nessuno · modello base', 'dit.run.none': 'Nessuno · DiT originale',
  'lora.run.imported': 'Importati nello studio', 'lora.run.loose': 'File sciolti nella cartella',
  'lora.run.versions': ' · {0} versioni', 'lora.run.files': ' · {0} file',
  'lora.epoch': 'Epoca {0}', 'lora.stopped': ' · fermato', 'lora.best': ' · migliore al controllo',
  'lora.kind.lm': 'LoRA di composizione', 'lora.kind.dit': 'LoRA sul DiT',
  'lora.fact.rank': 'rank {0}', 'lora.fact.mb': '{0} MB',
  'lora.fact.trigger': 'parola chiave «{0}»', 'lora.fact.trigger.title': 'Richiama lo stile del LoRA quando è all’inizio della descrizione.',
  'lora.fact.tokenizer': 'tokenizer {0}', 'lora.fact.tokenizer.title': 'Il tokenizer audio usato dal trainer per questo training.',
  'lora.fact.held': 'controllo {0}', 'lora.fact.lowest': ' · il più basso',
  'lora.fact.held.title': 'Errore sulle canzoni che il trainer tiene da parte: più basso è meglio. Serve solo a confrontare le versioni dello stesso training.',
  'lora.imported': 'Importato: lo trovi già scelto qui sopra, sotto «Importati nello studio». Regola l’intensità e applica.',
  'lora.folder.read': 'Cartella letta: {0} LoRA trovati. Sono negli elenchi qui sopra, divisi per training.',
  'lora.folder.none': 'Nessuna cartella: gli elenchi mostrano solo i LoRA importati.',
  'dit.saving': 'Salvo la scelta…',
  'dit.applied.now': 'In uso da subito: {0}. Vale dalla prossima canzone, senza riavvio e senza copie del modello.',
  'dit.problem': 'Il LoRA sul suono non è stato caricato e suona il DiT originale: {0}',
  'dit.problem.steps': 'I passi scelti non sono in uso: il LoRA sul suono agisce in tutti i passi. Di solito manca memoria video per tenere anche i pesi originali. Dettaglio: {0}',
  'dit.steps.all': 'tutti', 'dit.steps.range': 'passi {0}–{1} di {2}', 'dit.steps.one': 'solo il passo {0} di {1}', 'dit.steps.suffix': ' · passi {0}–{1}',
  'loader.lead': 'Uno sulla composizione e uno sul suono: si possono usare insieme.',
  'loader.lm.title': 'Composizione',
  'loader.lm.lead': 'Cambia quello che il modello scrive: melodia, struttura, stile, voce. In Lucere AFV1 Trainer è il training del modello di composizione.',
  'loader.run': 'Training', 'loader.version': 'Versione',
  'loader.strength.hint': '1 è il LoRA così com’è stato allenato. Oltre 1,2 circa il testo cantato comincia a perdersi.',
  'loader.dit.title': 'Suono', 'loader.dit.tag': 'DiT · sperimentale',
  'loader.dit.lead': 'Cambia come suona: timbro, strumenti, resa del mix. In Lucere AFV1 Trainer è il training del DiT.',
  'loader.dit.hint': '1 è il LoRA così com’è stato allenato.',
  'loader.steps': 'Passi in cui agisce', 'loader.steps.from': 'dal passo', 'loader.steps.to': 'al passo',
  'loader.steps.all': 'Tutti', 'loader.steps.start': 'Solo inizio', 'loader.steps.end': 'Solo fine',
  'loader.steps.hint': 'Flash crea il suono in 15 passi: i primi fissano struttura e timbro, gli ultimi i dettagli fini. Con «Solo inizio» gli ultimi passi li fa il modello originale: può dare un suono più pulito, con lo stile un po’ meno marcato. «Solo fine» fa il contrario. Da giudicare a orecchio, con lo stesso seed. Con una parte dei passi servono circa 2,5 GB di memoria video in più.',
  'loader.source': 'Da dove arrivano i LoRA', 'loader.folder': 'Cartella dei training',
  'loader.folder.about': 'Scrivi qui il percorso completo della cartella data/runs di Lucere AFV1 Trainer: ogni training compare negli elenchi qui sopra con tutte le versioni che ha salvato, anche mentre il training è ancora in corso (riapri questa finestra per vedere le nuove). Va bene anche qualsiasi altra cartella di file LoRA, sottocartelle comprese. I file restano dove sono. Lascia vuoto e premi il pulsante per non usarla più.',
  'loader.import': 'Oppure importa un file LoRA (.safetensors)',
  'loader.how': 'Come funziona',
  'loader.how.version.title': 'Versione.',
  'loader.how.version': 'Il trainer salva il LoRA più volte durante un training, una per epoca. «Migliore al controllo» è la versione con l’errore più basso sulle canzoni che il trainer tiene da parte: un buon punto di partenza, ma decide l’orecchio. Il numero «controllo» serve solo a confrontare le versioni dello stesso training.',
  'loader.how.live.title': 'Senza riavvio.',
  'loader.how.live': 'I due tipi di LoRA di Lucere AFV1 Trainer vengono caricati dal motore mentre è acceso: Applica subito vale dalla canzone successiva, senza riavvio e senza copie del modello sul disco. Lo stesso vale per cambiare l’intensità e per tornare al modello base o al DiT originale.',
  'loader.how.restart.title': 'Quando serve il riavvio.',
  'loader.how.restart': 'Quello che il motore non riesce a caricare mentre è acceso (un LoRA sul modello di composizione con rank oltre 64, un motore che non usa il modello BF16, un LoRA sul DiT nella modalità a poca VRAM) viene fuso in una copia del modello, circa 4 GB per il modello di composizione e circa 6 GB per il DiT, che il motore legge all’avvio. La copia precedente viene cancellata al riavvio.',
  'dit.base': 'DiT originale', 
  
  'dit.merging': 'Preparo il DiT con il LoRA (circa 6 GB): da pochi secondi a un paio di minuti…',
  
  
  'ws.all': 'Tutti i brani', 'ws.choose-preset': 'Scegli un preset', 'ws.no-project': 'Nessun progetto',
  'ws.project.details': 'Dettagli del progetto', 'ws.project.new': 'Nuovo progetto',
  'ws.ffmpeg': 'FFmpeg serve per incorporare i metadati in MP3 e FLAC.',
  'ws.cover.save': 'Impossibile salvare la copertina.',
  'ws.cover.type': 'Scegli un PNG o un JPEG fino a 5 MiB.',
  'ws.project.saved': 'Progetto salvato.', 'ws.draft.saved': 'Bozza salvata nel progetto.',
  'ws.preset.save': 'Salva preset', 'ws.preset.update': 'Aggiorna preset',
  'ws.preset.saved': 'Preset salvato.', 'ws.preset.removed': 'Preset rimosso.',
  'ws.mark.go': 'Vai al punto', 'ws.mark.cut': 'Rigenera da qui', 'ws.mark.remove': 'Rimuovi',
  'ws.mark.remove.aria': 'Rimuovi il segnalibro {0}', 'ws.mark.add': 'Segna {0}',
  'ws.pick.remove': 'Rimuovi scelta', 'ws.pick.choose': 'Scegli questa versione',
  'ws.tray.choose': 'Scegli una traccia',
  'ws.play': 'Riproduci', 'ws.pause': 'Pausa',
  'ws.compare.error': 'Riproduzione non disponibile: {0}',
  'ws.assign.updated': 'Assegnazione aggiornata.',
  'ws.pick.done': 'Versione scelta per il progetto.', 'ws.pick.cleared': 'Scelta rimossa.'
};

export const tables = { en, it };
const storageKey = 'frequenza-language';
const listeners = new Set();
let language = 'en';
try {
  if (localStorage.getItem(storageKey) === 'it') language = 'it';
} catch { /* The default language is used when browser storage is unavailable. */ }

export const currentLanguage = () => language;
export const languageHeader = () => ({ 'X-Studio-Lang': language });

export function t(key, ...values) {
  const template = tables[language][key] ?? en[key] ?? key;
  return template.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? ''));
}

// The element's own text: its first text node that holds words (children such as inputs stay in place).
function ownText(element) {
  return [...element.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.nodeValue.trim());
}

function setOwnText(element, text) {
  const node = ownText(element);
  if (!node) return element.append(text);
  const [, before, after] = /^(\s*)[\s\S]*?(\s*)$/.exec(node.nodeValue);
  node.nodeValue = (before ? ' ' : '') + text + (after ? ' ' : '');
}

// data-i18n="key" translates the element's text; data-i18n-attr="placeholder:key;aria-label:key" its attributes.
export function translatePage(root = document) {
  document.documentElement.lang = language;
  for (const element of root.querySelectorAll('[data-i18n]')) {
    const key = element.dataset.i18n;
    if (!(key in en)) en[key] = ownText(element)?.nodeValue.trim() ?? '';   // the English text is the one in the page
    setOwnText(element, t(key));
  }
  for (const element of root.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of element.dataset.i18nAttr.split(';')) {
      const [attribute, key] = pair.split(':');
      if (!(key in en)) en[key] = element.getAttribute(attribute) ?? '';
      element.setAttribute(attribute, t(key));
    }
  }
}

export function setLanguage(next) {
  language = next === 'it' ? 'it' : 'en';
  try { localStorage.setItem(storageKey, language); } catch { /* Not kept, but applied to this page. */ }
  translatePage();
  for (const listener of listeners) listener(language);
}

export const onLanguage = listener => { listeners.add(listener); };
