# Lucere Frequenza Studio

*[English version](README.md)*

Uno studio locale per scrivere, ascoltare ed esportare canzoni con [ACE Music](https://acemusic.ai/) V1 Flash, con il pulsante **LoRA** per i LoRA fatti con [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer).

Lo studio è una pagina web servita dal tuo computer. Manda le richieste al motore ufficiale di ACE Music attraverso la sua API HTTP e aggiunge quello che al motore manca: progetti, preset, segnalibri, confronto A/B, esportazioni con i metadati, un convertitore audio e caricamento dei LoRA. L'interfaccia è in inglese; l'italiano si sceglie dal menu in alto a destra.

È un progetto indipendente della comunità. Non è fatto né approvato da chi produce ACE Music e non contiene né il motore né il modello: l'installazione li scarica entrambi dalle fonti ufficiali.

## Requisiti

- Windows 10/11 a 64 bit
- Una scheda grafica NVIDIA. Sviluppato e provato solo su Windows 11 con una RTX 4090 (24 GB). L'installazione scarica i pesi a precisione piena (BF16); con schede con meno memoria il motore potrebbe non starci
- Circa 10 GB di spazio su disco per i pesi del modello, qualche altro per l'ambiente Python del motore, e circa 4 GB in più solo se un LoRA sul modello di composizione va fuso in una copia del modello, oppure circa 6 GB per un LoRA sul DiT (vedi [LoRA](#lora))
- [Pinokio](https://pinokio.co/), oppure Node.js 22.13 o successivo. Lo studio in sé non richiede pacchetti npm né Python
- Facoltativo: FFmpeg nel `PATH`, per scrivere artista, album e copertina negli MP3 e FLAC esportati e per [convertire file audio](#converti-audio)

## Uso in Pinokio

1. Apri **Lucere Frequenza Studio** e premi **Install**. Scarica il motore ufficiale per Windows x64 dalle [release di ACE Music V1 Flash](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases), ne verifica lo SHA-256, esegue il setup del motore e gli fa scaricare i pesi del modello (circa 10 GB) se non ci sono già.
2. Premi **Start**. La voce **Open the studio** compare appena la pagina è disponibile. Aspetta che lo stato in alto dica **Motore pronto** (uno o due minuti la prima volta).
3. Per una prima prova premi **Carica un esempio** e genera una variante da 30 secondi. Il lettore fa sentire l'anteprima mentre la canzone è ancora in lavorazione.

**Update** aggiorna questo repository e installa l'ultimo motore ufficiale. **Reset** rimuove solo l'installazione locale del motore; i pesi del modello, le tue canzoni e i tuoi LoRA restano.

In Pinokio i pesi stanno in `<cartella di Pinokio>/checkpoints/ACE-Music-V1-Flash`, fuori dalla cartella del launcher, così sopravvivono a una reinstallazione. Le canzoni sono in `app/data/songs`, progetti e preset in `app/data/studio.sqlite`, i LoRA in `app/data/adapters`.

## Uso senza Pinokio

```powershell
cd app

# Installa il motore ufficiale, il suo ambiente e i pesi del modello
node engine.mjs

# Avvia lo studio e il motore, poi apri l'indirizzo stampato
node server.mjs --port 8780

# Oppure collega lo studio a un servizio ACE Music già avviato
node server.mjs --port 8780 --ace-url http://127.0.0.1:23765
```

Senza Pinokio i pesi vanno in `app/models/ACE-Music-V1-Flash`. Usa `--models <cartella>` (per entrambi i comandi) o la variabile `ACEMUSIC_MODELS` per tenerli altrove. Altre opzioni: `--out <cartella>` per le canzoni, `--studio-data <cartella>` per progetti e preset, `--staged` per caricare meno modelli insieme (più lento, senza sovrapposizione dell'anteprima). `ACEMUSIC_BIN` indica un motore installato da te, `FREQUENZA_ENGINE_DIR` la cartella `app/.engine` di un'altra copia, `FREQUENZA_FFMPEG` il percorso di FFmpeg.

Se hai già l'archivio del motore, esegui `node engine.mjs --archive "C:\percorso\acemusic-windows-amd64.zip"` con il suo file `.sha256` accanto.

## Scrivere e ascoltare

- Scegli una canzone con testo o uno strumentale. La descrizione dice come deve suonare: stile, strumenti, atmosfera, tipo di voce. Scrivi il testo con `[Verse]`, `[Chorus]` e gli altri tag di sezione; i pulsanti li inseriscono al cursore.
- Imposta durata e numero di varianti. In **Impostazioni avanzate** trovi BPM, tonalità, battiti per misura, seed e una partitura ABC facoltativa.
- Ogni traccia finita si può scaricare in MP3, FLAC o WAV, rinominare e mettere tra i preferiti. Una generazione in corso si può mettere in pausa, continuare o terminare. **Rigenera da un punto** conserva l'inizio di un brano e riscrive il resto.
- **Progetto** filtra la libreria e assegna i nuovi brani al progetto attivo. Un progetto tiene una bozza, un artista, un album e una copertina; le esportazioni dei suoi brani li portano come metadati.
- Scegli una traccia come **A** e un'altra come **B**, poi **Confronta A/B**: il lettore mantiene la posizione quando passi dall'una all'altra.
- **Preset personali** salva la descrizione e le impostazioni musicali. I **Segnalibri** segnano i punti di un brano a cui tornare, o da cui rigenerare.

## Libera VRAM e Ricarica il modello

Accanto allo stato del motore, in alto nella pagina, c'è un pulsante che cambia secondo lo stato.

- **Libera VRAM** spegne il motore, che è l'unica parte dello studio a usare la scheda video: la sua memoria torna a disposizione degli altri programmi (un gioco, un altro programma di AI, un editor video). La pagina resta aperta: brani, progetti, preset e scelte dei LoRA restano, e puoi ancora ascoltare i brani salvati nella libreria, scaricarli e convertire audio. Una canzone in generazione o in coda viene interrotta: la pagina chiede conferma prima.
- **Ricarica il modello** riaccende il motore, con le scelte dei LoRA di quel momento. Ci mette quanto un avvio normale (da uno a tre minuti); lo stato dice *Caricamento motore* e poi *Motore pronto*.

Mentre il modello è scaricato lo stato dice *Modello scaricato · VRAM libera* e Genera è spento. Il pulsante compare solo quando il motore l'ha avviato lo studio: con `--ace-url` il motore è di un altro programma, ed è lì che va fermato e avviato. Se il motore si è fermato per un altro motivo, lo stesso pulsante propone di riaccenderlo.

## Converti audio

**Converti audio**, accanto al pulsante LoRA, trasforma un file audio del tuo computer in un altro formato: per esempio un FLAC in un MP3.

1. Premi **Converti audio** e scegli il file (fino a 2 GB; qualsiasi cosa FFmpeg sappia leggere, compreso l'audio di un video).
2. Scegli il formato e, dove c'è una scelta, la qualità: MP3 (320, 256, 192 o 128 kbps), FLAC, WAV (24 o 16 bit), M4A con AAC (256, 192 o 128 kbps), OGG Vorbis (256, 192 o 128 kbps), Opus (192, 128 o 96 kbps).
3. Premi **Converti**. Il browser salva il nuovo file con il nome dell'originale e la nuova estensione.

La conversione la fa FFmpeg sul tuo computer: deve essere nel `PATH` (oppure indicato dalla variabile `FREQUENZA_FFMPEG`); la finestra elenca solo i formati che il tuo FFmpeg sa scrivere. Niente viene mandato altrove e il motore non c'entra, quindi funziona anche mentre il motore si sta caricando o è spento. Titolo, artista e album vengono conservati; la copertina viene conservata in MP3 e FLAC. Lo studio tiene il file convertito nella sua cartella dei dati solo fino alla conversione successiva, o per quindici minuti, e converte un file alla volta.

## LoRA

Il pulsante **LoRA** apre una finestra con due schede, una per ciascun tipo di LoRA che [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer) produce. Si possono usare insieme, ed entrambi vengono applicati mentre il motore è acceso.

- **Composizione**: i LoRA sul modello di composizione, quello che scrive la canzone (melodia, struttura, stile, voce). Usano lo stesso formato dei LoRA della comunità per ACE Music V1 Flash (tensori `<strato>/<modulo>/A` e `/B`, `rank` e `alpha` nei metadati); un file pesa circa 120 MB a rank 32.
- **Suono · DiT · sperimentale**: i LoRA sul DiT, la parte del modello che trasforma la composizione in suono (timbro, strumenti, resa del mix). Un file di questo tipo ha `target: dit` nei metadati e nomina i tensori di `dit/weights.safetensors` che cambia (`<nome del tensore>.A` e `.B`); pesa circa 63 MB a rank 16 e non ha parola chiave.

1. Premi **LoRA**. Il pulsante dice quanti LoRA sono in uso (*LoRA · 1 attivo*).
2. La prima volta apri **Da dove arrivano i LoRA** e di' allo studio dove sono i tuoi LoRA:
   - **Cartella dei training**: scrivi il percorso completo della cartella `data/runs` di Lucere AFV1 Trainer e premi **Leggi questa cartella**. Ogni training compare negli elenchi con tutte le versioni che ha salvato, anche mentre è ancora in corso (riapri la finestra per vedere le nuove). Va bene anche qualsiasi altra cartella di file LoRA, fino a tre livelli di sottocartelle. Niente viene copiato.
   - **Importa un file LoRA**: scegli un file `.safetensors` (fino a 700 MB). Viene copiato in `app/data/adapters` e compare sotto *Importati nello studio*.
3. Nella scheda del tipo che vuoi, scegli il **Training** e poi la **Versione**. Il trainer salva un LoRA a ogni epoca: l'elenco mostra l'epoca di ogni file e segna *migliore al controllo*, la versione con l'errore più basso sulle canzoni che il trainer tiene da parte, che è quella proposta quando scegli un training. È un buon punto di partenza, ma decide l'orecchio. Sotto gli elenchi, piccole etichette mostrano rank, dimensione, parola chiave, il tokenizer audio usato dal trainer e il valore di *controllo*, che serve solo a confrontare le versioni dello stesso training.
4. Imposta l'**intensità**. 1 è il LoRA così com'è stato allenato. Sulla composizione, valori più alti spingono di più l'effetto ma il testo comincia a perdersi; nelle nostre prove le parole tenevano fino a circa 1,2.
5. Premi **Applica subito**. Il LoRA è in uso dalla canzone successiva: il motore non viene riavviato e accanto al modello non viene scritto niente. Lo stesso vale per cambiare intensità o versione, o per scegliere **Nessuno · modello base** o **Nessuno · DiT originale**.

Lo studio rifiuta un cambio mentre una canzone è in lavorazione o in coda: una canzone si fa in più passaggi, e un cambio a metà mescolerebbe due modelli nella stessa canzone. Aspetta che finisca e applica di nuovo.

**Parola chiave automatica.** Finché è in uso un LoRA di composizione con una parola chiave, lo studio la mette all'inizio di ogni descrizione (`parola, descrizione…`), anche per le richieste mandate tramite API. Non la ripete se la descrizione comincia già con quella parola, e una descrizione vuota resta vuota. Una riga sotto il campo della descrizione dice quali LoRA sono in uso. Togli la spunta da **Aggiungi da solo la parola chiave …** nella scheda Composizione per scriverla tu: per il LoRA in uso vale da subito, senza riavvio.

### Come funziona

Il motore non ha un'opzione per i LoRA. Lo studio li aggiunge da fuori, senza cambiare alcun file del motore o del modello:

- All'avvio costruisce un piccolo ambiente Python in `app/data/lora-runtime/python` che punta all'ambiente del motore e aggiunge due plugin da `app/lora-runtime`. Ci vogliono pochi secondi, una volta per ogni versione del motore. Poi avvia il motore con `serve --ar-python <quell'ambiente> --audio-python <quell'ambiente>`.
- **Composizione.** Il modello di composizione del motore gira su [vLLM](https://github.com/vllm-project/vllm), che può aggiungere un LoRA a ogni richiesta. Il plugin per vLLM (`frequenza_lora.py`) accende questa possibilità e dà a ogni richiesta il LoRA scritto in `app/data/lora-runtime/state.json`, che **Applica subito** riscrive. Il LoRA viene convertito una volta nel formato che vLLM legge e tenuto in `app/data/lora-runtime/cache` (solo quello in uso).
- **Suono.** Il DiT gira nel processo audio del motore. Lì il secondo plugin (`frequenza_dit_lora.py`) legge `app/data/lora-runtime/dit-state.json` prima di ogni pezzo di audio e porta ogni peso toccato dal LoRA a `W + B·A · alpha/rank · intensità`, ripartendo sempre dal peso originale letto da `dit/weights.safetensors`. Un altro LoRA o un'altra intensità non si sommano mai al precedente, e tornare al DiT originale ridà esattamente i pesi originali. Cambiare un LoRA sul DiT richiede pochi secondi, all'inizio della canzone successiva.

Che cosa aspettarsi, misurato sull'unica macchina di prova (Windows 11, RTX 4090):

- Composizione: il risultato coincide con la copia fusa a meno degli arrotondamenti, lo stesso seed con lo stesso LoRA ridà la stessa canzone, e una canzone con un LoRA richiede un po' più di tempo di una senza (una canzone di 45 secondi richiedeva da 17 a 18 secondi con il modello base e da 21 a 25 con un LoRA). Con il caricamento al volo acceso anche il modello base arrotonda i numeri in modo leggermente diverso, quindi un seed annotato con una versione precedente dello studio può dare ora una canzone diversa.
- Suono: in una prova sul processore i pesi in memoria erano, bit per bit, quelli di una copia del DiT con il LoRA fuso dentro, e tornavano quelli originali togliendolo. Sulla scheda video, la stessa canzone di 30 secondi con lo stesso seed, fatta tre volte (DiT originale, LoRA sul DiT applicato subito, di nuovo DiT originale), ha dato la seconda volta la stessa composizione con un suono diverso, e il primo e il terzo file audio identici campione per campione. Ogni canzone ha richiesto da 8 a 10 secondi, con o senza LoRA. Quanto si sente dipende dal LoRA: nelle prove del trainer l'effetto di un LoRA sul DiT era piccolo.

### Un LoRA sul suono solo in una parte dei passi (sperimentale)

Flash crea ogni pezzo di audio in 15 passi: i primi fissano la struttura e il timbro generale, gli ultimi i dettagli fini. Nella scheda **Suono**, sotto l'intensità, **Passi in cui agisce** fa lavorare il LoRA solo in alcuni di questi passi:

- **Tutti** (passi da 1 a 15): come sempre.
- **Solo inizio** (passi 1–8): gli ultimi passi li fa il DiT originale. L'idea è un suono più pulito con lo stile un po' meno marcato.
- **Solo fine** (passi 9–15): il contrario.
- Oppure scrivi tu il primo e l'ultimo passo.

Poi premi **Applica subito**: vale dalla canzone successiva. Lo stato in alto nella scheda mostra i passi in uso («… × 0.70 · passi 1–8»). Va giudicato a orecchio, con lo stesso seed e la stessa descrizione.

**Come funziona.** Con una parte dei passi il plugin tiene in memoria video anche i valori originali delle matrici che il LoRA cambia (circa 2,5 GB in più con i LoRA del trainer, che toccano 151 matrici, metà del DiT) e scambia i due gruppi tra un passo e l'altro: nei passi scelti i pesi sono esattamente quelli del LoRA sempre acceso, fuori esattamente quelli originali. Tra una canzone e l'altra restano i pesi del LoRA. Se la memoria video non basta per il secondo gruppo, il LoRA resta acceso in tutti i passi e la scheda lo dice. Tornando a **Tutti** quella memoria viene restituita.

**Limiti.** Vale solo quando il LoRA è caricato mentre il motore gira: non con la modalità a poca VRAM, non con il DiT compilato, non con la copia fusa (lì il LoRA è in tutti i passi e lo studio rifiuta la scelta).

**Cosa è stato misurato** (dicembre 2026, scheda da 24 GB, un LoRA sul DiT a 0,7, 60 secondi di un brano rock cantato rifatti con le stesse note e lo stesso rumore per ogni scelta):

| Scelta | Distanza dal LoRA in tutti i passi | Distanza dal DiT originale |
|---|---|---|
| DiT originale | 0,94 | 0 |
| Tutti i passi | 0 | 0,94 |
| Passi 1–5 | 0,40 | 0,86 |
| Passi 1–8 (Solo inizio) | 0,35 | 0,90 |
| Passi 1–11 | 0,29 | 0,92 |
| Passi 9–15 (Solo fine) | 0,86 | 0,32 |
| Tutti i passi, altro rumore | 0,99 | 1,22 |

(distanza tra spettri mel: 0 è lo stesso suono; l'ultima riga dice quanto si sposta un brano cambiando solo il rumore di partenza.) In parole: l'impronta del LoRA nasce quasi tutta nei primi passi. Con **Solo inizio** il brano resta vicino a quello con il LoRA sempre acceso e i dettagli li rifinisce il modello originale; con **Solo fine** il brano resta quasi quello del modello originale. I numeri dicono quanto cambia, non se è meglio: se Solo inizio suoni più pulito lo decide il tuo orecchio, e questo è un solo brano con un solo LoRA.

Dentro lo studio, con i passi 1–8 scelti dalla scheda, un brano cantato di 60 secondi è uscito in 23 secondi e uno di 3 minuti in 48, senza errori (20 secondi quello da 60 con tutti i passi). La memoria video è passata da 18,8 a 22 GB su 24: ci sta, con circa 2,5 GB di margine.

### Quando serve ancora una copia del modello

In questi casi il pulsante dice **Applica e riavvia il motore**, e lo studio fa quello che facevano le versioni precedenti: costruisce una copia con il LoRA fuso dentro e riavvia il motore su quella, che torna pronto in due o tre minuti. Le generazioni in corso si interrompono. **Prepara per il prossimo avvio** salva la scelta (e costruisce la copia) senza riavviare.

- Composizione: il LoRA ha un rank oltre 64, oppure il motore non usa il modello a precisione piena (BF16). La copia del modello di composizione occupa circa 4 GB e richiede pochi secondi (`serve --target`).
- Suono: il motore gira nella modalità a poca VRAM (`ACEMUSIC_LOW_VRAM=1`) o con il DiT compilato (`ACEMUSIC_COMPILE=1`), dove i pesi non si possono cambiare sul posto. La copia della cartella `dit` occupa circa 6 GB in `app/data/adapters` e richiedeva da 5 a 13 secondi sulla nostra macchina (`serve --dit`). Un LoRA sul DiT scelto così passa da solo al caricamento al volo al successivo avvio normale, e la sua copia viene cancellata.
- Un modello non si è caricato con i plugin. Lo studio se ne accorge, riavvia il motore senza di loro e se lo ricorda per quella versione del motore (`app/data/lora-runtime/refused.json`; cancella il file per riprovare, un aggiornamento del motore lo toglie da solo).

Lo studio tiene solo le copie in uso e cancella le altre a ogni avvio. La fusione la fa lo studio stesso (`app/lora-merge.mjs`, solo Node) e dà gli stessi numeri, bit per bit, della formula di riferimento calcolata con PyTorch. I LoRA richiedono il modello BF16 e funzionano quando è lo studio ad avviare il motore con la cartella standard dei modelli.

## API locale

Il server ascolta solo sull'indirizzo di loopback. Inoltra al motore generazione, cronologia ed esportazione; per tutte le opzioni del motore vedi la [documentazione HTTP di ACE Music V1 Flash](https://github.com/ACE-Music/ACE-Music-V1-Flash/blob/main/docs/API.md). I messaggi di errore sono in inglese, oppure in italiano con l'intestazione `X-Studio-Lang: it`.

| Metodo e percorso | Risultato |
| --- | --- |
| `GET /studio/status` | Stato di avvio, versione e informazioni del motore |
| `GET /api/sessions?q=&sort=newest&offset=0` | La libreria, 20 brani per pagina |
| `POST /api/sessions` | Una generazione o un gruppo di varianti (`title` e `project_id` li gestisce lo studio) |
| `GET /api/sessions/{id}` | Stato e impostazioni di un brano |
| `GET /api/sessions/{id}/events?since=0` | Progressi, partitura ed estremi dei campioni PCM disponibili |
| `GET /api/sessions/{id}/pcm?start=0&end=48000` | Un secondo di PCM stereo 48 kHz float32, quando disponibile |
| `GET /api/sessions/{id}/flac` | Il file audio; anche `wav` e `mp3`. Aggiungi `?download=Titolo` per un download con nome e metadati |
| `POST /api/sessions/{id}/pause`, `resume`, `stop` | Controllo della generazione |
| `POST /api/sessions/{id}/song` | Modifica di titolo e voto |
| `POST /api/sessions/{id}/retake` | Un nuovo brano che conserva l'inizio fino a `seconds` |
| `GET /studio/workspace` | Progetti, preset e progetto di ogni brano |
| `GET /studio/adapters` | I LoRA (ognuno con il suo `kind`, `lm` o `dit`), quello in uso, quello scelto per il prossimo avvio, la cartella dei LoRA, `live`: se una scelta viene applicata subito, `dit`: il LoRA sul DiT in uso e quello per il prossimo avvio, `ditLive`: se un LoRA sul DiT viene applicato subito, `ditRuntime`: se il motore cambia il DiT mentre è acceso (nessuna copia), `ditProblem`: perché il LoRA sul DiT scelto non suona, `ditSteps`: il numero di passi del risolutore (15; una scelta sul DiT che agisce solo in una parte ha `first` e `last`). Un LoRA letto dalla cartella delle run del trainer ha anche `epoch`, `tokenizer`, `held` (errore di controllo) e `best` |
| `POST /studio/adapters` | Importa, scegli, cartella dei LoRA, riavvia, parola chiave, LoRA sul DiT (intestazione `X-Studio: adapters`) |
| `POST /studio/engine?unload` | Spegne il motore e libera la memoria della scheda video (intestazione `X-Studio: engine`); risponde come `/studio/status`, con `readiness: "unloaded"` |
| `POST /studio/engine?reload` | Riaccende il motore (stessa intestazione); la risposta arriva subito, con `readiness: "warming"` |
| `GET /studio/convert` | I formati che FFmpeg sa scrivere qui, ognuno con le sue scelte di qualità |
| `POST /studio/convert?format=mp3&quality=320` | Converte il file audio mandato come corpo (intestazione `X-Studio: convert`); risponde con `id`, `format` e `bytes` |
| `GET /studio/convert?get=ID&download=Nome` | Il file convertito, come download |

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

// Usa un LoRA a intensità 1 ("name": "" è il modello base). La risposta dice se è in uso da subito
// ("live": true) o se il motore va riavviato con quel LoRA.
const adapters = base + "/studio/adapters";
const headers = { "X-Studio": "adapters", "Content-Type": "application/json" };
const choice = await fetch(adapters, { method: "POST", headers, body: JSON.stringify({ name: "mio_lora", scale: 1 }) });
if (!(await choice.json()).live) await fetch(adapters + "?restart", { method: "POST", headers, body: "{}" });

// Converti un file audio (un File o un Blob) in MP3 a 320 kbps, poi leggi il risultato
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

# Usa un LoRA a intensità 1; riavvia il motore solo se non è stato applicato subito
studio = {"X-Studio": "adapters"}
if not post("/studio/adapters", {"name": "mio_lora", "scale": 1}, studio)["live"]:
    post("/studio/adapters?restart", {}, studio)

# Converti un file audio in MP3 a 320 kbps, poi salva il risultato
with open("brano.flac", "rb") as source:
    request = Request(base + "/studio/convert?format=mp3&quality=320", data=source.read(), method="POST",
                      headers={"X-Studio": "convert", "Content-Type": "application/octet-stream"})
with urlopen(request) as response:
    converted = json.load(response)["id"]
with urlopen(base + "/studio/convert?get=" + converted) as response, open("brano.mp3", "wb") as target:
    target.write(response.read())
```

### Curl

```bash
curl http://127.0.0.1:8780/studio/status
curl -H "Content-Type: application/json" -d '{"caption":"Instrumental cinematic strings","duration":30}' http://127.0.0.1:8780/api/sessions
curl http://127.0.0.1:8780/api/sessions/ID/flac -o brano.flac

# converti un file audio: mandalo, poi prendi il risultato con l'id della risposta
curl -X POST -H "X-Studio: convert" -H "Content-Type: application/octet-stream" --data-binary @brano.flac "http://127.0.0.1:8780/studio/convert?format=mp3&quality=320"
curl "http://127.0.0.1:8780/studio/convert?get=ID" -o brano.mp3

# LoRA: elenco, importa un file, sceglilo a intensità 1 (la risposta ha "live": true quando è in uso da subito),
# riavvia il motore (serve solo quando "live" è false)
curl http://127.0.0.1:8780/studio/adapters
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/octet-stream" --data-binary @lora-e10.safetensors "http://127.0.0.1:8780/studio/adapters?import=mio_lora"
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"name":"mio_lora","scale":1}' http://127.0.0.1:8780/studio/adapters
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{}' "http://127.0.0.1:8780/studio/adapters?restart"
# leggi i LoRA da una tua cartella, senza copiarli ("" smette di usarla); si chiamano poi "dir:<percorso dentro la cartella>"
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"folder":"D:/Musica/LoRA"}' "http://127.0.0.1:8780/studio/adapters?folder"
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"name":"dir:mia_run/lora-e10","scale":1}' http://127.0.0.1:8780/studio/adapters
# spegni (off) o riaccendi (on) la parola chiave automatica del LoRA in uso, senza riavvio
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{}' "http://127.0.0.1:8780/studio/adapters?trigger=off"
# un LoRA sul DiT ("" è il DiT originale): in uso dalla canzone successiva quando la risposta ha "live": true;
# altrimenti (modalità a poca VRAM) viene costruita una copia del DiT e il motore la usa dopo un riavvio
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"name":"dir:mia_run/mia_run_dit_lora-e04","scale":1}' "http://127.0.0.1:8780/studio/adapters?dit"
# lo stesso LoRA solo nei passi da 1 a 8 su 15 ("first" e "last"; senza, in tutti i passi)
curl -X POST -H "X-Studio: adapters" -H "Content-Type: application/json" -d '{"name":"dir:mia_run/mia_run_dit_lora-e04","scale":1,"first":1,"last":8}' "http://127.0.0.1:8780/studio/adapters?dit"
```

In PowerShell usa `curl.exe` e fai attenzione alle virgolette nei corpi JSON.

## Test

```powershell
cd app
node --test
```

I test coprono la fusione del LoRA (modello di composizione e DiT) su un piccolo modello inventato, i nomi dei LoRA letti da una cartella e la lettura del diario del trainer, e controllano che ogni testo esista in entrambe le lingue. Non avviano il motore e non eseguono FFmpeg.

La scelta dei passi di un LoRA sul suono ha un controllo suo, da eseguire con il Python del motore su un piccolo modello inventato (non serve la scheda video): `python -I tests/dit_lora_window_test.py` da `app`. A ogni chiamata del modello controlla quali pesi sono al loro posto.

## Licenza e uso responsabile

Il codice di questo progetto è sotto [Apache License 2.0](LICENSE); i crediti sono in [NOTICE](NOTICE).

Il motore e i pesi di ACE Music V1 Flash non fanno parte di questo progetto e hanno le loro condizioni: la [ACE Music v1 Flash Community License](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE) permette l'uso commerciale entro certi limiti (oltre una soglia di fatturato, o per offrire la generazione di musica come servizio, serve una licenza separata da chi produce il modello). Leggi l'accordo; questo riassunto non è un parere legale. Un modello con un LoRA fuso dentro è un derivato del modello e ricade sotto la stessa licenza. Le sue regole d'uso valgono per quello che generi: tra l'altro, non imitare la voce di un cantante reale e riconoscibile senza il suo consenso, e allena i LoRA solo su musica che hai il diritto di usare.
