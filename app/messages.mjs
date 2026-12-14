// Texts the server sends to the browser, in English (default) and Italian.
// The browser names its language in the X-Studio-Lang header; the terminal always gets English.
const en = {
  'port.invalid': 'Invalid HTTP port.',
  'engine.preparing': 'Preparing the ACE Music engine…',
  'engine.restarting': 'Restarting the ACE Music engine…',
  'engine.unmanaged': 'This engine is not started by the studio with the standard model: restart it by hand.',
  'engine.external': 'This engine was not started by the studio: stop it and start it where it runs.',
  'engine.unloaded': 'The model is unloaded and the graphics memory is free. Press Reload model to generate again.',
  'engine.starting': 'Starting the ACE Music service…',
  'engine.unreachable': 'No ACE Music service can be reached.',
  'engine.install': 'Install the engine first (Install in Pinokio, or "node engine.mjs"), then open the studio again.',
  'engine.weights': 'Model weights missing in {0}: {1}. Run the installation again to download them.',
  'engine.spawn': 'The engine could not be started: {0}',
  'engine.exited': 'The engine stopped ({0}). {1}',
  'engine.offline': 'ACE Music engine not connected.',
  'engine.gateway': 'The ACE Music engine cannot be reached. Check its state in the studio and in the terminal.',
  'engine.url': 'Give the local HTTP address of the ACE Music service, without a path.',
  'request.large': 'Request too large.',
  'request.json-type': 'Use Content-Type application/json.',
  'request.json': 'The body must be a valid JSON object.',
  'request.host': 'A local host address is required.',
  'request.origin': 'Request origin not allowed.',
  'request.path': 'Path not available.',
  'request.forbidden': 'Operation not allowed.',
  'title.long': 'The title must be text of at most 170 characters.',
  'title.warning': 'Generation started. Some titles were not saved: use Rename in the library.',
  'project.warning': 'Generation started. Assign the songs to the project from the library.',
  'export.ffmpeg': 'FFmpeg is not available to embed the metadata.',
  'export.failed': 'The metadata could not be embedded in this file.',
  'convert.ffmpeg': 'Converting audio needs FFmpeg, and the studio did not find it.',
  'convert.format': 'Unknown format or quality.',
  'convert.busy': 'Another file is being converted: wait until it is finished.',
  'convert.size': 'The file is too large: the limit is 2 GB.',
  'convert.empty': 'The file is empty.',
  'convert.failed': 'This file could not be converted: FFmpeg found no sound it can read in it.',
  'convert.gone': 'The converted file is no longer kept: convert it again.',
  'text.invalid': 'Invalid text value.',
  'text.long': 'The text is longer than {0} characters.',
  'draft.invalid': 'Invalid draft.',
  'option.invalid': 'Invalid option.',
  'song.invalid': 'Invalid song.',
  'id.invalid': 'Invalid identifier.',
  'project.missing': 'Project not found.',
  'project.name': 'Give the project a name.',
  'project.assign-first': 'Assign the song to the project before choosing it.',
  'cover.type': 'Choose a PNG or JPEG cover.',
  'cover.missing': 'Cover not available.',
  'preset.name': 'Give the preset a name.',
  'preset.missing': 'Preset not found.',
  'bookmark.position': 'Invalid audio position.',
  'lora.invalid': 'This is not a valid LoRA file.',
  'lora.size': 'LoRA file incomplete or too large.',
  'lora.format': 'Incompatible format. Use a LoRA for ACE Music V1 Flash made with Lucere AFV1 Trainer: for the language model (rank and alpha in the metadata, tensors named layer/module/A and B) or for the DiT (target dit in the metadata).',
  'lora.kind': 'This LoRA is of the other kind: a LoRA for the language model is chosen in the Composition card, a LoRA for the DiT in the Sound card.',
  'lora.busy': 'A LoRA is already being prepared.',
  'lora.name': 'Invalid name. Use letters, digits, hyphens and underscores.',
  'lora.exists': 'A LoRA with this name is already there.',
  'lora.import': 'Import failed.',
  'lora.choice': 'Invalid name or strength.',
  'lora.missing': 'LoRA file not found.',
  'lora.base': 'The model file the LoRA is merged into was not found or cannot be read: {0}',
  'lora.mismatch': 'The LoRA does not match this model: {0}',
  'lora.nonfinite': 'The LoRA contains invalid values, or the strength is too high: {0}',
  'lora.empty': 'The LoRA contains no matrices.',
  'lora.disk': 'Not enough free disk space: the merged model needs about {0} GB.',
  'lora.merge': 'The model with the LoRA could not be built: {0}',
  'lora.wait': 'A song is being made or is waiting in the queue: wait until it is finished, then apply.',
  'lora.steps': 'Invalid steps: from step 1 to step {0}, the first not after the last.',
  'lora.steps-runtime': 'The choice of steps only works when the LoRA is loaded while the engine runs: not in low-VRAM mode, nor with a compiled DiT.',
  'lora.folder': 'Folder not found. Write its full path, for example D:\\Music\\LoRA.',

  'master.settings': 'Mastering settings not valid.',
  'master.silent': 'This audio cannot be measured: it is empty or silent.',
  'master.song': 'Song not valid.',
  'master.busy': 'A mastering is already running: wait for it to finish.',
  'master.failed': 'The mastering did not succeed: {0}',
  'master.missing': 'This song has no master.',
  'master.format': 'Unknown format.',
  'master.ffmpeg': 'Mastering needs FFmpeg, and the studio did not find it.',
  'master.engine': 'To create the master the engine must be running: the studio takes the audio of the song from it.',
  'master.no-audio': 'This song has no audio yet to make a master from.',
  'wave.ffmpeg': 'Drawing the waveform needs FFmpeg, and the studio did not find it.',
  'wave.unreadable': 'This audio cannot be read to draw its waveform.'
};

const it = {
  'port.invalid': 'Porta HTTP non valida.',
  'engine.preparing': 'Preparazione del motore ACE Music…',
  'engine.restarting': 'Riavvio del motore ACE Music…',
  'engine.unmanaged': 'Questo motore non è avviato dallo studio con il modello standard: riavvialo a mano.',
  'engine.external': 'Questo motore non è stato avviato dallo studio: fermalo e avvialo dove gira.',
  'engine.unloaded': 'Il modello è scaricato e la memoria della scheda video è libera. Premi Ricarica il modello per generare di nuovo.',
  'engine.starting': 'Avvio del servizio ACE Music…',
  'engine.unreachable': 'Nessun servizio ACE Music raggiungibile.',
  'engine.install': 'Installa prima il motore (Install in Pinokio, oppure "node engine.mjs"), poi riapri lo studio.',
  'engine.weights': 'Pesi del modello mancanti in {0}: {1}. Ripeti l’installazione per scaricarli.',
  'engine.spawn': 'Impossibile avviare il motore: {0}',
  'engine.exited': 'Il motore si è fermato ({0}). {1}',
  'engine.offline': 'Motore ACE Music non connesso.',
  'engine.gateway': 'Motore ACE Music non raggiungibile. Controlla lo stato nello studio e il terminale.',
  'engine.url': 'Indica l’indirizzo HTTP locale del servizio ACE Music, senza percorsi.',
  'request.large': 'Richiesta troppo grande.',
  'request.json-type': 'Usa Content-Type application/json.',
  'request.json': 'Il corpo deve essere un oggetto JSON valido.',
  'request.host': 'Serve un indirizzo host locale.',
  'request.origin': 'Origine della richiesta non autorizzata.',
  'request.path': 'Percorso non disponibile.',
  'request.forbidden': 'Operazione non consentita.',
  'title.long': 'Il titolo deve essere un testo di massimo 170 caratteri.',
  'title.warning': 'Generazione avviata. Alcuni titoli non sono stati salvati: usa Rinomina nella libreria.',
  'project.warning': 'Generazione avviata. Assegna i brani al progetto dalla libreria.',
  'export.ffmpeg': 'FFmpeg non è disponibile per incorporare i metadati.',
  'export.failed': 'Impossibile incorporare i metadati in questo file.',
  'convert.ffmpeg': 'Per convertire l’audio serve FFmpeg, e lo studio non l’ha trovato.',
  'convert.format': 'Formato o qualità sconosciuti.',
  'convert.busy': 'C’è già un file in conversione: attendi che finisca.',
  'convert.size': 'Il file è troppo grande: il limite è 2 GB.',
  'convert.empty': 'Il file è vuoto.',
  'convert.failed': 'Impossibile convertire questo file: FFmpeg non ci ha trovato un audio leggibile.',
  'convert.gone': 'Il file convertito non è più conservato: convertilo di nuovo.',
  'text.invalid': 'Valore di testo non valido.',
  'text.long': 'Il testo supera il limite di {0} caratteri.',
  'draft.invalid': 'Bozza non valida.',
  'option.invalid': 'Opzione non valida.',
  'song.invalid': 'Brano non valido.',
  'id.invalid': 'Identificatore non valido.',
  'project.missing': 'Progetto non trovato.',
  'project.name': 'Dai un nome al progetto.',
  'project.assign-first': 'Assegna il brano al progetto prima di sceglierlo.',
  'cover.type': 'Scegli una copertina PNG o JPEG.',
  'cover.missing': 'Copertina non disponibile.',
  'preset.name': 'Dai un nome al preset.',
  'preset.missing': 'Preset non trovato.',
  'bookmark.position': 'Posizione audio non valida.',
  'lora.invalid': 'Questo non è un file LoRA valido.',
  'lora.size': 'File LoRA incompleto o troppo grande.',
  'lora.format': 'Formato incompatibile. Usa un LoRA per ACE Music V1 Flash fatto con Lucere AFV1 Trainer: sul modello di composizione (rank e alpha nei metadati, tensori chiamati strato/modulo/A e B) oppure sul DiT (target dit nei metadati).',
  'lora.kind': 'Questo LoRA è dell’altro tipo: un LoRA sul modello di composizione si sceglie nella scheda Composizione, un LoRA sul DiT nella scheda Suono.',
  'lora.busy': 'Un LoRA è già in preparazione.',
  'lora.name': 'Nome non valido. Usa lettere, numeri, trattini e underscore.',
  'lora.exists': 'Esiste già un LoRA con questo nome.',
  'lora.import': 'Importazione fallita.',
  'lora.choice': 'Nome o intensità non validi.',
  'lora.missing': 'File LoRA non trovato.',
  'lora.base': 'Il file del modello in cui fondere il LoRA non è stato trovato o non si legge: {0}',
  'lora.mismatch': 'Il LoRA non corrisponde a questo modello: {0}',
  'lora.nonfinite': 'Il LoRA contiene valori non validi, oppure l’intensità è troppo alta: {0}',
  'lora.empty': 'Il LoRA non contiene matrici.',
  'lora.disk': 'Spazio su disco insufficiente: il modello fuso occupa circa {0} GB.',
  'lora.merge': 'Impossibile costruire il modello con il LoRA: {0}',
  'lora.wait': 'C’è una canzone in corso o in coda: attendi che finisca, poi applica.',
  'lora.steps': 'Passi non validi: dal passo 1 al passo {0}, il primo non dopo l’ultimo.',
  'lora.steps-runtime': 'La scelta dei passi vale solo quando il LoRA è caricato mentre il motore gira: non con la modalità a poca memoria video né con il DiT compilato.',
  'lora.folder': 'Cartella non trovata. Scrivi il percorso completo, per esempio D:\\Musica\\LoRA.',

  'master.settings': 'Impostazioni del mastering non valide.',
  'master.silent': 'Questo audio non si può misurare: è vuoto o è silenzio.',
  'master.song': 'Brano non valido.',
  'master.busy': 'C’è già un mastering in corso: attendi che finisca.',
  'master.failed': 'Il mastering non è riuscito: {0}',
  'master.missing': 'Questo brano non ha un master.',
  'master.format': 'Formato sconosciuto.',
  'master.ffmpeg': 'Per il mastering serve FFmpeg, e lo studio non l’ha trovato.',
  'master.engine': 'Per creare il master serve il motore acceso: è da lì che lo studio prende l’audio del brano.',
  'master.no-audio': 'Questo brano non ha ancora un audio da cui fare il master.',
  'wave.ffmpeg': 'Per disegnare la forma d’onda serve FFmpeg, e lo studio non l’ha trovato.',
  'wave.unreadable': 'Questo audio non si riesce a leggere per disegnarne la forma d’onda.'
};

export const catalogs = { en, it };

// A text kept as key and arguments, so it can be shown later in the reader's language.
export const note = (key, ...args) => ({ key, args });

export function localize(lang, value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return String(value);
  if (!value.key) return value.message || '';
  const template = (catalogs[lang] || en)[value.key] ?? en[value.key] ?? value.key;
  return template.replace(/\{(\d+)\}/g, (_, index) => localize(lang, (value.args || [])[Number(index)]));
}

export class StudioError extends Error {
  constructor(key, status, args) {
    super(localize('en', { key, args }));
    this.key = key;
    this.args = args;
    this.status = status;
  }
}

export const fail = (key, status = 400, ...args) => new StudioError(key, status, args);

export function requestLanguage(req) {
  return req.headers['x-studio-lang'] === 'it' ? 'it' : 'en';
}
