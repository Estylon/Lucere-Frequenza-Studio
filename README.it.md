# Lucere Frequenza Studio

*[English version](README.md)*

Uno studio locale per scrivere, ascoltare ed esportare canzoni con [ACE Music](https://acemusic.ai/) V1 Flash, con il pulsante **Carica LoRA** per i LoRA fatti con [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer).

Lo studio è una pagina web servita dal tuo computer. Manda le richieste al motore ufficiale di ACE Music attraverso la sua API HTTP e aggiunge quello che al motore manca: progetti, preset, segnalibri, confronto A/B, esportazioni con i metadati e caricamento dei LoRA. L'interfaccia è in inglese; l'italiano si sceglie dal menu in alto a destra.

È un progetto indipendente della comunità. Non è fatto né approvato da chi produce ACE Music e non contiene né il motore né il modello: l'installazione li scarica entrambi dalle fonti ufficiali.

## Requisiti

- Windows 10/11 a 64 bit
- Una scheda grafica NVIDIA. Sviluppato e provato solo su Windows 11 con una RTX 4090 (24 GB). L'installazione scarica i pesi a precisione piena (BF16); con schede con meno memoria il motore potrebbe non starci
- Circa 10 GB di spazio su disco per i pesi del modello, qualche altro per l'ambiente Python del motore, e circa 4 GB in più solo se un LoRA va fuso in una copia del modello (vedi [Carica LoRA](#carica-lora))
- [Pinokio](https://pinokio.co/), oppure Node.js 22.13 o successivo. Lo studio in sé non richiede pacchetti npm né Python
- Facoltativo: FFmpeg nel `PATH`, per scrivere artista, album e copertina negli MP3 e FLAC esportati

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

## Carica LoRA

Lo studio carica i LoRA sul modello di composizione di ACE Music V1 Flash: i file prodotti da [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer), che usano il formato dei LoRA della comunità (tensori `<strato>/<modulo>/A` e `/B`, `rank` e `alpha` nei metadati). Un file pesa circa 120 MB a rank 32.

1. Premi **Carica LoRA**.
2. Di' allo studio dove sono i tuoi LoRA, in uno di questi due modi:
   - **Cartella dei tuoi LoRA**: scrivi il percorso completo di una cartella (per esempio la cartella `data/runs` di Lucere AFV1 Trainer) e premi **Leggi questa cartella**. Tutti i LoRA che contiene, anche nelle sottocartelle fino a tre livelli, compaiono nell'elenco segnati *dalla tua cartella*. Non viene copiato nulla: un LoRA che alleni domani c'è già la prossima volta che apri la finestra.
   - **Importa un file LoRA**: scegli un file `.safetensors` (fino a 700 MB). Viene copiato in `app/data/adapters`.
3. Scegli un LoRA nell'elenco. La finestra mostra il rank e, se il file la contiene, la parola chiave che richiama lo stile.
4. Regola l'**intensità**. 1 è il LoRA così com'è stato allenato. Valori più alti accentuano l'effetto ma il testo comincia a perdersi; nelle nostre prove le parole hanno retto fino a circa 1,2.
5. Premi **Applica subito**. Il LoRA è in uso dalla canzone successiva: il motore non viene riavviato e accanto al modello non viene scritto nulla. Lo stesso vale per cambiare intensità, scegliere un altro LoRA o tornare al **Modello base**.

Lo studio rifiuta il cambio mentre una canzone è in corso o in coda: una canzone è fatta di tre passaggi del modello di composizione, e un cambio a metà mescolerebbe due modelli nella stessa canzone. Aspetta che finisca e applica di nuovo.

**Parola chiave automatica.** Finché è in uso un LoRA con una parola chiave, lo studio la mette all'inizio di ogni descrizione (`parola, descrizione…`), anche per le richieste fatte via API. Non la ripete se la descrizione comincia già con quella parola, e una descrizione vuota resta vuota. Sotto il campo della descrizione una riga dice quale LoRA è in uso. Per scriverla a mano togli la spunta **Aggiungi da solo la parola chiave** nella finestra Carica LoRA: per il LoRA in uso vale da subito, senza riavvio.

### Come funziona

Il modello di composizione del motore gira su [vLLM](https://github.com/vllm-project/vllm), che sa aggiungere un LoRA a ogni richiesta, ma il motore non ha un'opzione per attivarlo. Lo studio lo fa da fuori, senza cambiare nessun file del motore:

- All'avvio prepara un piccolo ambiente Python in `app/data/lora-runtime/python` che punta all'ambiente del motore e aggiunge un solo plugin di vLLM (`app/lora-runtime/frequenza_lora.py`). Bastano pochi secondi, una volta per ogni versione del motore.
- Avvia il motore con `serve --ar-python <quell'ambiente>`. Il plugin accende il supporto LoRA di vLLM e dà a ogni richiesta il LoRA scritto in `app/data/lora-runtime/state.json`, che **Applica subito** riscrive.
- Il LoRA viene convertito una volta nel formato che vLLM legge e tenuto in `app/data/lora-runtime/cache` (grande più o meno quanto il LoRA; resta solo quello in uso).

Che cosa aspettarsi, misurato sull'unico computer su cui è stato provato (Windows 11, RTX 4090): il risultato coincide con quello della copia fusa a meno degli arrotondamenti, lo stesso seme con lo stesso LoRA ridà la stessa canzone, e una canzone con un LoRA richiede un po' più di tempo di una senza (una canzone di 45 secondi ha richiesto 17-18 secondi con il modello base e 21-25 con un LoRA). Con il caricamento al volo attivo anche il modello base arrotonda i numeri in modo leggermente diverso: un seme annotato con una versione precedente dello studio può dare ora una canzone diversa.

### Quando serve ancora una copia del modello

In questi casi il pulsante dice **Applica e riavvia il motore** e lo studio fa quello che le versioni precedenti facevano sempre: prepara una copia del modello di composizione con il LoRA fuso dentro (circa 4 GB, pochi secondi) e riavvia il motore su quella copia (`serve --target`), che torna pronto in due o tre minuti (sul nostro computer un avvio su una copia fusa ha richiesto circa due minuti e mezzo, contro circa uno sul modello base). Le generazioni in corso si interrompono. **Prepara per il prossimo avvio** salva la scelta senza riavviare.

- Il LoRA ha un rank oltre 64.
- Il motore non sta usando il modello a precisione piena (BF16).
- Il motore sta usando una copia fusa per una scelta precedente: il primo cambio lo riavvia, i successivi si applicano subito.
- Il modello di composizione non si è caricato con il plugin. Lo studio se ne accorge, riavvia il motore senza, e se lo ricorda per quella versione del motore (`app/data/lora-runtime/refused.json`; cancella il file per riprovare, un aggiornamento del motore lo toglie da solo).

Lo studio tiene solo la copia in uso e cancella l'altra a ogni avvio. La fusione la fa lo studio stesso (`app/lora-merge.mjs`, solo Node) e dà gli stessi numeri, bit per bit, della formula di riferimento `W + B·A · alpha/rank · intensità` calcolata con PyTorch. Carica LoRA richiede il modello di composizione BF16 (`lm/model.safetensors`) e funziona quando è lo studio ad avviare il motore con la cartella standard dei modelli.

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
| `GET /studio/adapters` | I LoRA, quello in uso, quello scelto per il prossimo avvio, la cartella dei LoRA, e `live`: se una scelta viene applicata subito |
| `POST /studio/adapters` | Importa, scegli, cartella dei LoRA, riavvia, parola chiave (intestazione `X-Studio: adapters`) |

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
```

### Curl

```bash
curl http://127.0.0.1:8780/studio/status
curl -H "Content-Type: application/json" -d '{"caption":"Instrumental cinematic strings","duration":30}' http://127.0.0.1:8780/api/sessions
curl http://127.0.0.1:8780/api/sessions/ID/flac -o brano.flac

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
```

In PowerShell usa `curl.exe` e fai attenzione alle virgolette nei corpi JSON.

## Test

```powershell
cd app
node --test
```

I test coprono la fusione del LoRA su un piccolo modello inventato e i nomi dei LoRA letti da una cartella, e controllano che ogni testo esista in entrambe le lingue. Non avviano il motore.

## Licenza e uso responsabile

Il codice di questo progetto è sotto [Apache License 2.0](LICENSE); i crediti sono in [NOTICE](NOTICE).

Il motore e i pesi di ACE Music V1 Flash non fanno parte di questo progetto e hanno le loro condizioni: la [ACE Music v1 Flash Community License](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE) permette l'uso commerciale entro certi limiti (oltre una soglia di fatturato, o per offrire la generazione di musica come servizio, serve una licenza separata da chi produce il modello). Leggi l'accordo; questo riassunto non è un parere legale. Un modello con un LoRA fuso dentro è un derivato del modello e ricade sotto la stessa licenza. Le sue regole d'uso valgono per quello che generi: tra l'altro, non imitare la voce di un cantante reale e riconoscibile senza il suo consenso, e allena i LoRA solo su musica che hai il diritto di usare.
