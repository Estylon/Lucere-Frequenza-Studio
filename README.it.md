# Lucere Frequenza Studio

*[English version](README.md)*

Uno studio locale per scrivere, ascoltare ed esportare canzoni con [ACE Music](https://acemusic.ai/) V1 Flash, con il pulsante **LoRA** per i LoRA fatti con [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer).

Lo studio è una pagina web servita dal tuo computer. Manda le richieste al motore ufficiale di ACE Music attraverso la sua API HTTP e aggiunge quello che al motore manca: progetti, preset, segnalibri, confronto A/B, un editor della partitura, [cover](#cover), esportazioni con i metadati, un convertitore audio, mastering, tracce separate (stem), aiuto per testo e stile dal tuo Ollama e caricamento dei LoRA. L'interfaccia è in inglese; l'italiano si sceglie dal menu in alto a destra.

È un progetto indipendente della comunità. Non è fatto né approvato da chi produce ACE Music e non contiene né il motore né il modello: l'installazione li scarica entrambi dalle fonti ufficiali.

## Requisiti

- Windows 10/11 a 64 bit
- Una scheda grafica NVIDIA. Sviluppato e provato solo su Windows 11 con una RTX 4090 (24 GB). L'installazione scarica i pesi a precisione piena (BF16); con schede con meno memoria il motore potrebbe non starci
- Circa 10 GB di spazio su disco per i pesi del modello, qualche altro per l'ambiente Python del motore, e circa 4 GB in più solo se un LoRA sul modello di composizione va fuso in una copia del modello, oppure circa 6 GB per un LoRA sul DiT (vedi [LoRA](#lora))
- [Pinokio](https://pinokio.co/), oppure Node.js 22.13 o successivo. Lo studio in sé non richiede pacchetti npm né Python
- FFmpeg, per le [cover](#cover), il [mastering](#mastering), la forma d'onda, le [tracce separate](#tracce-separate-stem), [convertire file audio](#converti-audio) e scrivere artista, album e copertina negli MP3 e FLAC esportati. Pinokio lo ha già; senza Pinokio mettilo nel `PATH` oppure indicalo con la variabile `FREQUENZA_FFMPEG`. Senza FFmpeg il resto dello studio funziona e queste parti dicono che cosa manca
- Solo per le [cover](#cover) di registrazioni: [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer) sullo stesso computer, con il suo trascrittore e il suo scrittore di spartiti
- Circa 582 MB per DeFormer, il separatore a 12 strumenti, che **Install** scarica sui computer con una scheda NVIDIA (vedi [tracce separate](#tracce-separate-stem)); per farlo girare servono almeno 10 GB liberi sulla scheda (una scheda da 12 GB), e va alla velocità piena con circa 16 GB
- Facoltativo: circa 84 MB per Demucs, che lo studio scarica la prima volta che chiedi le [tracce separate](#tracce-separate-stem) con lui, e circa 110 MB per gli stem di ogni brano di tre minuti (circa 300 MB per quattro minuti con DeFormer)
- Facoltativo: [Ollama](https://ollama.com/) sullo stesso computer con un modello a tua scelta, per l'[aiuto alla scrittura](#aiuto-alla-scrittura-e-modalità-semplice). Lo studio non lo installa e non scarica modelli

## Uso in Pinokio

1. Apri **Lucere Frequenza Studio** e premi **Install**. Scarica il motore ufficiale per Windows x64 dalle [release di ACE Music V1 Flash](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases), ne verifica lo SHA-256, esegue il setup del motore e gli fa scaricare i pesi del modello (circa 10 GB) se non ci sono già. Su un computer con una scheda NVIDIA scarica poi DeFormer per le [tracce separate](#tracce-separate-stem) (circa 582 MB); se non ci riesce, l'installazione va avanti e la finestra potrà scaricarlo più tardi.
2. Premi **Start**. La voce **Open the studio** compare appena la pagina è disponibile. Aspetta che lo stato in alto dica **Motore pronto** (uno o due minuti la prima volta).
3. Per una prima prova premi **Carica un esempio** e genera una variante da 30 secondi. Il lettore fa sentire l'anteprima mentre la canzone è ancora in lavorazione.

**Update** aggiorna questo repository e installa l'ultimo motore ufficiale. **Reset** rimuove solo l'installazione locale del motore (e le copie scaricate di Demucs e DeFormer, che la finestra può riprendere); i pesi del modello, le tue canzoni con i loro master e stem, e i tuoi LoRA restano.

In Pinokio i pesi stanno in `<cartella di Pinokio>/checkpoints/ACE-Music-V1-Flash`, fuori dalla cartella del launcher, così sopravvivono a una reinstallazione. Le canzoni sono in `app/data/songs`, progetti e preset in `app/data/studio.sqlite`, i LoRA in `app/data/adapters`, i master in `app/data/masters`, gli stem in `app/data/stems`, le cover in `app/data/covers`.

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

Senza Pinokio i pesi vanno in `app/models/ACE-Music-V1-Flash`. Usa `--models <cartella>` (per entrambi i comandi) o la variabile `ACEMUSIC_MODELS` per tenerli altrove. Altre opzioni: `--out <cartella>` per le canzoni, `--studio-data <cartella>` per progetti e preset, `--staged` per caricare meno modelli insieme (più lento, senza sovrapposizione dell'anteprima). `ACEMUSIC_BIN` indica un motore installato da te, `FREQUENZA_ENGINE_DIR` la cartella `app/.engine` di un'altra copia, `FREQUENZA_FFMPEG` il percorso di FFmpeg, `LUCERE_TRAINER_DIR` la cartella di Lucere AFV1 Trainer (per le [cover](#cover)).

Se hai già l'archivio del motore, esegui `node engine.mjs --archive "C:\percorso\acemusic-windows-amd64.zip"` con il suo file `.sha256` accanto.

## Scrivere e ascoltare

Su uno schermo largo la pagina ha tre colonne che scorrono ognuna per conto suo: la composizione, i tuoi brani e i dettagli di quello scelto. **Studio**, **Scrittura** e **Ascolto**, in alto, scelgono se vedere tutto o una parte sola; sul telefono se ne vede una alla volta. **Genera musica** e il lettore sono sempre a vista.

- Scegli una canzone con testo o uno strumentale. La descrizione dice come deve suonare: stile, strumenti, atmosfera, tipo di voce. Scrivi il testo con `[Verse]`, `[Chorus]` e gli altri tag di sezione; i pulsanti li inseriscono al cursore.
- Imposta durata e numero di varianti. In **Impostazioni avanzate** trovi BPM, tonalità, battiti per misura, seed e una partitura ABC facoltativa.
- Ogni traccia finita si può scaricare in MP3, FLAC o WAV, rinominare e mettere tra i preferiti. Una generazione in corso si può mettere in pausa, continuare o terminare. **Rigenera da un punto** conserva l'inizio di un brano e riscrive il resto.
- **Progetto** filtra la libreria e assegna i nuovi brani al progetto attivo. Un progetto tiene una bozza, un artista, un album e una copertina; le esportazioni dei suoi brani li portano come metadati.
- Scegli una traccia come **A** e un'altra come **B**, poi **Confronta A/B**: il lettore mantiene la posizione quando passi dall'una all'altra.
- **Preset**, in cima alla composizione, salva la descrizione e le impostazioni musicali. I **Segnalibri** segnano i punti di un brano a cui tornare, o da cui rigenerare.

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

## Mastering

**Mastering**, nel dettaglio di un brano finito, lo porta al volume giusto per l'ascolto e ne rifinisce il timbro. Il brano non cambia mai: il master è un file in più, uno per brano.

1. Apri il brano, apri **Mastering** e premi **Crea il master**.
2. Scegli un **carattere**: Neutro (solo volume e limiter), Pulito, Caldo, Brillante, Potente o Voce avanti.
3. Scegli il **volume**: −16, −14, −12, −10 o −9 LUFS. I servizi di streaming riportano tutto a circa −14 LUFS: più forte di così lì non suona più forte, solo più compresso.
4. **Ritocchi** contiene bassi e alti (±4 dB), la compressione, il fronte stereo e il picco massimo (−2, −1 o −0,5 dB di picco vero).
5. Premi **Crea il master**. La finestra mostra volume, picco vero ed escursione prima e dopo, dice quanto ha dovuto lavorare il limiter e fa ascoltare l'originale e il master dallo stesso punto. **Confronta a pari volume** abbassa il più forte della differenza misurata, così giudichi il timbro e non il volume.

Il master si scarica in MP3, FLAC o WAV, con gli stessi metadati delle esportazioni del brano. Lo fa FFmpeg sul tuo computer (timbro, compressore leggero, guadagno, poi un limiter che lavora a quattro volte la frequenza di campionamento) e lo misura il misuratore EBU R128 di FFmpeg; lo studio fa fino a tre passate, correggendo il guadagno dopo ognuna, per arrivare entro 0,3 LU dal volume richiesto; quando il limiter non può dare di più, la finestra lo dice. I master stanno in `app/data/masters`.

## La forma d'onda del brano

Il dettaglio di un brano finito mostra la sua forma d'onda: quanto è forte lungo la sua durata. Un clic fa ascoltare da quel punto; le frecce spostano di cinque secondi. Quando il brano si può rigenerare da un punto, **Rigenera da …** sotto la forma d'onda prepara il taglio alla posizione del cursore; **Rigenera** resta da premere a te.

## Tracce separate (stem)

**Tracce separate (stem)**, nel dettaglio di un brano finito, lo divide in tracce separate. In cima alla finestra si sceglie il modello (la scelta resta):

- **Demucs · 4 tracce**: voce, batteria, basso e tutti gli altri strumenti insieme. Sul processore. Licenza MIT.
- **DeFormer · 12 strumenti**: voce, batteria, basso, chitarra elettrica, chitarra acustica, pianoforte, tastiere e synth, archi, fiati, percussioni intonate, sitar ed effetti, più **il resto** (quello che nessuno dei dodici prende, così tutte le tracce sommate ridanno il brano). Sulla scheda video. **CC BY-NC 4.0: le tracce sono solo per uso non commerciale.** Vedi [DeFormer](#deformer) più sotto.

Con Demucs:

1. La prima volta premi **Scarica Demucs**. Lo studio scarica tre file in `app/.engine/stems` (circa 84 MB): due piccoli pacchetti Python da PyPI e il modello `htdemucs` dai server di Meta. Ogni file viene controllato con uno SHA-256 scritto nel codice dello studio. [Demucs](https://github.com/adefossez/demucs) ha licenza MIT.
2. Premi **Separa le tracce**. Sulla macchina di sviluppo un brano di 3 minuti richiede circa un minuto; puoi chiudere la finestra, il lavoro continua.
3. La finestra fa ascoltare le quattro tracce insieme, ognuna con il suo volume, **Solo** e **Muto**; **Senza voce** e **Solo voce** sono a un clic. Ogni traccia, e lo strumentale (il brano senza la voce), si scarica in MP3, FLAC o WAV.

Demucs gira con il Python del motore, che ha già PyTorch, e **sul processore**: la scheda video resta al motore musicale. Nell'ambiente del motore non viene installato niente: i due pacchetti vengono scompattati nella cartella dello studio e aggiunti al percorso di importazione solo per quel lavoro. La separazione non è perfetta: in una traccia può restare un'ombra delle altre. Gli stem di un brano occupano circa 110 MB per tre minuti e stanno in `app/data/stems`; **Elimina le tracce** li toglie. Servono FFmpeg e un motore avviato almeno una volta.

### DeFormer

[DeFormer](https://github.com/facebookresearch/DeFormer) è il separatore di Meta FAIR; il suo modello è [`facebook/DeFormer`](https://huggingface.co/facebook/DeFormer) su Hugging Face. Codice e modello hanno licenza **CC BY-NC 4.0**: le tracce che produce sono solo per uso non commerciale.

- **Install** lo scarica sui computer con una scheda NVIDIA (`node stems.mjs --download deformer`); altrove, o se non è riuscito, **Scarica DeFormer** nella finestra fa lo stesso. Sono il codice che separa (otto file da un commit fissato del repository degli autori, senza la parte di addestramento) e il modello `deformer_m.pt` (610 MB), in `app/.engine/deformer`, ogni file controllato con uno SHA-256 scritto in `app/stems.mjs`. Il modello viene aperto con il lettore ristretto di PyTorch (`weights_only`).
- Gira con il Python del motore **sulla scheda video** (`app/deformer_stems.py`) e va alla velocità piena con circa **15,5 GB liberi**. Con meno memoria separa due strumenti alla volta, o uno, e ci mette di più, con lo stesso risultato: gli servono almeno **10 GB liberi** (una scheda da 12 GB). Quanti prenderne insieme lo sceglie all'inizio dalla memoria libera, e se a metà la memoria finisce rifà quel pezzo con meno strumenti alla volta. Queste soglie sono stime: la velocità piena (13,8 GB al massimo) è misurata su una RTX 4090, le altre no. Quando la memoria per la velocità piena è occupata dal motore, lo studio **spegne il motore**, separa e **lo riaccende da solo**, anche se la separazione fallisce o viene annullata. Non parte mentre una canzone è in generazione o in coda, mentre Lucere AFV1 Trainer sta facendo un training o mentre una cover sta ascoltando una canzone; intanto **Ricarica il modello** e l'ascolto delle cover aspettano.
- Sulla macchina di sviluppo (RTX 4090) richiede circa 1,75 secondi per ogni secondo di musica: 7 min 13 s per un brano di 4:08, al massimo 13,8 GB di memoria della scheda.
- Le tracce quasi vuote (più di 35 dB sotto il brano) sono nascoste; **Mostra anche le … tracce quasi vuote** le fa vedere. Lo strumentale è tutto tranne la voce, «il resto» compreso. Se una traccia separata supera il massimo (un colpo di batteria da solo può farlo), tutte le tracce vengono abbassate dello stesso valore e la finestra lo scrive.
- Gli autori lo danno debole sulle percussioni intonate e sugli effetti.

Due cambiamenti al modo in cui gira il codice degli autori, fatti nello script dello studio senza toccare i loro file: nell'attenzione due tensori arrivano a 32 bit e uno a 16, e PyTorch allora usa il calcolo lento, quindi li porto tutti e tre a 16 bit; e il decoder, che gli autori fanno girare sui dodici strumenti insieme (circa 25 GB per una finestra di 4 secondi, più di quanto tiene una scheda da 24 GB), gira su quattro strumenti alla volta (tratta ogni strumento per conto suo). Misurato su 4 secondi di un brano: le tracce con l'attenzione a 16 e a 32 bit differiscono di oltre 190 dB sotto il segnale, e decodificare quattro strumenti alla volta o uno alla volta dà lo stesso risultato. Il decoder originale a dodici strumenti insieme non si è potuto confrontare, perché non entra nella memoria della scheda.

## Aiuto alla scrittura e modalità semplice

Se usi [Ollama](https://ollama.com/) sullo stesso computer, lo studio può chiedere le parole a uno dei **tuoi** modelli. Per questo non viene installato né scaricato niente e non serve nessuna chiave: lo studio parla solo con un Ollama a un indirizzo di loopback (`http://127.0.0.1:11434` se non lo cambi), e tutta questa parte resta nascosta quando Ollama non c'è.

- Scrivi poche parole in **La tua idea** in cima alla composizione, poi **✎ Scrivi dall'idea** sotto la descrizione o sopra il testo. Il modello scrive nella casella mentre lo guardi; **Ferma** lo interrompe e **Annulla quello che ha scritto** rimette quello che c'era.
- **Sistema il testo** tiene le tue parole e aggiunge i tag delle sezioni, spezza i versi troppo lunghi e ripete il ritornello parola per parola.
- **Semplice** (accanto a **Completa**) lascia solo l'idea, il tipo di canzone, la durata e il numero di varianti: **Crea canzone** fa scrivere al modello titolo, descrizione e testo e manda subito la canzone al motore.

Premi il pulsante con l'ingranaggio per scegliere il modello e dove farlo girare. **Sul processore** (la scelta iniziale) è più lento, ma lascia la scheda video al motore musicale; **Decide Ollama** è più veloce quando la scheda ha spazio, ma un secondo modello su una scheda che contiene già il motore può far fallire una canzone. I modelli che Ollama fa girare sui propri server sono segnalati: con quelli l'idea e il testo escono dal tuo computer.

Al modello viene spiegato come ACE Music vuole i suoi due testi: la descrizione in inglese, in poche frasi, senza il nome di artisti, gruppi o canzoni; il testo con i tag delle sezioni, versi di lunghezza simile e solo parole originali. Quello che scrive è una bozza: leggila prima di generare. La qualità dipende dal modello che hai scelto. Le impostazioni stanno in `app/data/writer.json`.

## Schede dei brani e scheda PDF

- Nella libreria ogni brano è una **scheda** con la sua copertina: quella del progetto, se il progetto ne ha una, altrimenti due colori presi dal brano (sempre gli stessi) con l'iniziale del titolo. Sotto il titolo compaiono i segni di quello che il brano ha già: **Master**, **Tracce separate**.
- Le **versioni** di un brano stanno nella stessa scheda: una rigenerazione da un punto e i brani generati insieme (2, 3 o 4 per volta). In cima c'è la più recente, o quella scelta come riferimento del progetto; **N altre versioni** apre e chiude le altre. I pulsanti precedente/successivo del lettore seguono l'ordine che si vede.
- Lo studio segna da quale brano nasce una versione nel momento in cui la crea (tabella `versions` di `app/data/studio.sqlite`), perché il motore non conserva l'origine di una rigenerazione: i brani fatti prima di questa funzione restano schede separate. `POST /api/sessions` accetta anche `version_of` (l'id del brano a cui il nuovo va unito).
- **Scheda PDF**, tra i pulsanti di scaricamento nei dettagli del brano, crea un solo file con titolo, durata, BPM, tonalità e seed, la descrizione, il testo (nomi delle sezioni in grassetto, su due colonne se è lungo) e lo **spartito su pentagramma**: un rigo per la voce e uno per lo strumento, con chiave, armatura, metro, accordi e nomi delle sezioni. Se nella casella della partitura c'è un testo modificato, il PDF usa quello.
- Accanto al pulsante si sceglie se scrivere i **nomi delle note** sullo spartito: «Do Re Mi» mette il nome sotto ogni nota (Sib, Fa#…) e scrive in Do Re Mi anche gli accordi (Sib/Re, Dom7) e la tonalità; «C D E» mette i nomi con le lettere. Una nota legata prende il nome una volta sola. La scelta viene ricordata.
- Il PDF nasce nella pagina, senza programmi esterni (`app/public/songpdf.js`, `sheet.js`, `score.js`). Limiti: lo spartito è una scrittura semplice e leggibile, non un'incisione da editore (niente gruppi irregolari; un cambio di tonalità mostra solo la nuova armatura); i caratteri fuori dall'alfabeto latino (giapponese, cirillico…) diventano «?», perché si usano i caratteri standard del PDF.

## L'editor della partitura

Prima dell'audio Flash scrive una partitura: la melodia della voce, quella dello strumento principale e gli accordi. Nei dettagli di un brano fatto con la partitura, **Partitura** la disegna come un piano roll; **Apri l'editor** permette di cambiarla.

- Un clic su un punto vuoto scrive una nota; trascinala per spostarla, trascina il suo bordo destro per cambiarne la durata, doppio clic o Canc per toglierla. La riga degli accordi si scrive a mano (C, Am7, F#m, C/E…). Puoi trasporre tutto, cambiare il tempo, aggiungere o togliere battute, annullare e ripetere.
- **Ascolta la partitura** suona le note scritte con un suono semplice fatto dal browser. **Esporta MIDI** le salva per un altro programma.
- **Rigenera con questa partitura** crea una nuova versione del brano; la vecchia resta com'è. **Usa nella composizione** porta la partitura nel modulo a sinistra.

Flash segue la tonalità, gli accordi e le melodie lente; sulle note veloci è meno preciso. Il cursore sul brano è un orientamento, non un metronomo: nell'audio una nota può arrivare un po' prima o un po' dopo del suo posto nella partitura.

## Cover

**Cover**, in alto, suona una canzone che esiste già in un altro stile: stesse parole, stessa melodia, suono nuovo. Parte da un file audio (da 20 secondi a 10 minuti) oppure, con **Fanne una cover** nei dettagli di un brano, da una canzone della libreria.

Flash non può ascoltare una registrazione. Lo studio fa quindi quello che farebbe un musicista: scrive le parole e lo spartito della canzone, e dà a Flash queste due cose insieme alla descrizione del nuovo stile. Il suono e la voce dell'originale non vengono copiati e non arrivano al motore.

1. **La canzone.** Scegli il file audio e premi **Apri la canzone**, poi falla ascoltare. Un modello scrive il testo, un altro lo spartito.
2. **Controlla testo e spartito.** È qui che una cover riesce o no: una parola sentita male verrà cantata male. Correggi il testo nella casella e lo spartito nell'editor; **Scrivilo ascoltando** riscrive il testo da capo. Puoi anche spostare tutto di qualche semitono, o solo la voce di un'ottava.
3. **Descrivi il nuovo stile.** Solo come deve suonare la cover: genere, voce, strumenti, atmosfera. **Descrivi l'originale** fa scrivere a un terzo modello, in inglese, come suona la canzone da cui sei partito. È un punto di partenza da cambiare, non una descrizione da tenere: lasciata così, la cover cercherà di suonare come l'originale, e la finestra te lo ricorda. Tempo e tonalità vengono dallo spartito. I LoRA in uso valgono come sempre.
4. **Genera la cover.** Finisce nella libreria come un brano nuovo.

**Che cosa serve.** Ascoltano tre modelli. Lo studio non ne scarica nessuno: usa quelli che trova sul computer.

| Modello | Che cosa scrive | Dove può stare |
|---|---|---|
| ACE-Step Transcriber | il testo | nel trainer, o in una cartella che indichi tu |
| ACE-Step Captioner | una descrizione di come suona la canzone | nel trainer, o in una cartella che indichi tu |
| SheetSage2-Refined | lo spartito | solo nel trainer |

Il posto più semplice è [Lucere AFV1 Trainer](https://github.com/Estylon/Lucere-AFV1-Trainer), che li ha tutti e tre: la sua pagina Preparazione li scarica (il trascrittore pesa 6,2 GB, il captioner altrettanto, lo scrittore di spartiti 3 GB). Lo studio cerca una cartella con il nome del trainer accanto alla sua e fino a tre livelli più in alto, e dove punta la tua cartella dei LoRA; la variabile `LUCERE_TRAINER_DIR` può indicarla anche lei.

**Modelli che ascoltano**, in fondo alla finestra, mostra cosa è stato trovato e permette di indicare un'altra cartella: un altro trainer, oppure una cartella con il trascrittore e il captioner in formato GGUF, ciascuno con il suo file `mmproj` (vengono cercate anche le sottocartelle, fino a tre livelli). Sono pubblicati come [`Esty/acestep-transcriber-GGUF`](https://huggingface.co/Esty/acestep-transcriber-GGUF) e [`dernet/acestep-captioner-GGUF`](https://huggingface.co/dernet/acestep-captioner-GGUF). Le versioni complete `safetensors` qui non funzionano.

I due girano in `llama-server` di llama.cpp. Lo studio preferisce quello del trainer (Windows), che ha tre correzioni al modo in cui viene letto l'audio. Un llama.cpp normale funziona, e lo studio lo usa, con un avviso, quando non ce n'è un altro; ma nella nostra prova con la build `b12977` ha sbagliato molte parole e ha descritto una ballata per pianoforte e violoncello come musica elettronica. Il programma che trova in una cartella viene eseguito, quindi indica solo cartelle di cui ti fidi.

**Una "n" al posto dell'a capo.** Su alcune canzoni il trascrittore scrive la lettera "n" all'inizio di una riga dove dovrebbe andare a capo, così strofe intere escono su una sola riga lunga. Lo studio se ne accorge (almeno tre di queste lettere, su righe lunghe), ridà al modello la sua stessa risposta fino alla prima di esse con un vero a capo al suo posto, e lo lascia continuare da lì. Nella nostra prova su nove canzoni italiane quattro venivano così; con questa correzione tutte e quattro sono andate a capo come si deve, senza lettere in più, e le altre cinque sono uscite come prima.

Un brano fatto dallo studio con uno spartito non ha bisogno di ascolto. Serve anche FFmpeg.

**La scheda video.** Testo e descrizione richiedono circa 8,5 GB di memoria video ciascuno, uno dopo l'altro, e lo spartito circa 6,5 GB; sulle schede con meno memoria una parte dei primi due resta nella memoria del computer. Quando il motore musicale ne lascia troppo poca, lo studio lo ferma per il tempo dell'ascolto e poi lo riaccende da solo. Non lo fa mentre un brano è in lavorazione.

**Che cosa è stato misurato**, su una RTX 4090. L'ascolto di una canzone di un minuto è durato 17 secondi e quello di una di quattro minuti e mezzo 27, più circa un minuto per riaccendere il motore. Nella prima cover confrontata con il suo originale, la melodia è rimasta quella dell'originale in 41–44 battute su 44. È una canzone sola: quanto una cover resta vicina dipende da quanto bene la canzone è stata sentita, e le melodie veloci o molto ornate vengono meno precise.

**Diritti e licenze.** Per pubblicare la cover di una canzone non tua serve il permesso di chi ne ha i diritti. I pesi dello scrittore di spartiti, *SheetSage2-Refined*, sono distribuiti con licenza **CC BY-NC 4.0**: solo uso non commerciale.

Le cover stanno in `app/data/covers`, ognuna con la sua copia della registrazione; **Elimina** nell'elenco le toglie.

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
| `GET /studio/master` | Le scelte del mastering (`presets`, `loudness`, `ceilings`, `defaults`), se FFmpeg c'è (`available`) e gli `ids` dei brani che hanno un master |
| `GET /studio/master/ID` | `master`: le impostazioni e le misure prima e dopo, oppure `null` |
| `POST /studio/master/ID` | Crea il master di un brano (intestazione `X-Studio: master`; corpo JSON con `preset`, `loudness`, `ceiling`, `compression`, `bass`, `treble`, `width`, tutti facoltativi) |
| `POST /studio/master/ID/remove` | Elimina il master (intestazione `X-Studio: master`) |
| `GET /studio/master/ID/audio` | Il master in FLAC; con `?download=Nome&format=mp3` (o `flac`, `wav`) come download |
| `GET /studio/waveform/ID` | La forma d'onda di un brano: `seconds`, e `peaks` e `levels` da 0 a 255 per al massimo 1000 fette; `?master` per il suo master |
| `GET /studio/stems` | Se gli stem si possono fare (`available`), lo stato del download di ogni modello (`kits.demucs`, `kits.deformer`), il brano in lavorazione (`busy`), i nomi delle tracce (`names`), i modelli (`models`) e gli `ids` dei brani che hanno gli stem |
| `POST /studio/stems/kit?model=demucs` | Scarica un modello (`demucs` o `deformer`) nella cartella dello studio (intestazione `X-Studio: stems`); seguilo con `GET /studio/stems` |
| `GET /studio/stems/ID` | Lo stesso stato, più `stems` (i dati degli stem del brano con il loro `model` e l'elenco delle tracce in `stems`, oppure `null`) e `job` con il suo `model`, lo `stage` (`audio`, `engine`, `separating`, `engine-back`) e il `progress` |
| `POST /studio/stems/ID?model=demucs` | Avvia la separazione di un brano con `demucs` (quello predefinito) o `deformer` e risponde subito (intestazione `X-Studio: stems`) |
| `POST /studio/stems/cancel`, `POST /studio/stems/ID/remove` | Ferma la separazione; elimina gli stem di un brano |
| `GET /studio/stems/ID/vocals` | Uno stem in FLAC (Demucs: `vocals`, `drums`, `bass`, `other`; DeFormer: `drums`, `bass`, `vocals`, `piano`, `ac_guitar`, `e_guitar`, `wind`, `pitched_perc`, `keys`, `sitar`, `sfx`, `strings`, `rest`); con `?download=Nome&format=mp3` come download, dove `instrumental` è il brano senza la voce |
| `GET /studio/cover` | Cover: se c'è FFmpeg (`available`), i modelli di ascolto trovati (`kit`), la cover in ascolto (`busy`) e l'elenco `covers` |
| `POST /studio/cover?title=Nome` | Apre una cover dal file audio mandato come corpo (intestazione `X-Studio: cover`); risponde con `cover` e il suo `id` |
| `POST /studio/cover/song/ID` | Apre una cover da un brano della libreria (corpo JSON con `title`, `lyrics`, `score`, `instrumental`) |
| `GET /studio/cover/COVER` | `cover`: testo, spartito, note e scelte; `job`: a che punto è l'ascolto; `error` |
| `POST /studio/cover/COVER/listen`, `POST /studio/cover/cancel` | Fa ascoltare la canzone e risponde subito: `{}` per il testo e lo spartito che mancano, `{"steps":["lyrics","style","score"]}` per dire cosa scrivere, anche sopra quello che c'è (`style` riempie `caption`); ferma l'ascolto |
| `POST /studio/cover/folder` | Indica la cartella dei modelli che ascoltano: `{"folder":"D:\\Modelli"}`; un testo vuoto torna a quella che trova lo studio |
| `POST /studio/cover/COVER/save` | Conserva le correzioni: `lyrics`, `score`, `title`, `caption`, `instrumental`, `steps` (semitoni, da −12 a 12), `octave` (da −1 a 1, solo la voce) |
| `POST /studio/cover/COVER/remove`, `GET /studio/cover/COVER/audio` | Elimina la cover; suona l'originale. La cover vera e propria è una normale `POST /api/sessions` con `abc: true`, lo `score`, i `lyrics` e la nuova `caption` |
| `GET /studio/writer` | L'aiuto alla scrittura: le sue `settings`, se Ollama risponde (`reachable`), i suoi `models` e le `languages` proposte |
| `POST /studio/writer/settings` | Salva `url`, `model` e `device` (`cpu` o `auto`) (intestazione `X-Studio: writer`) |
| `POST /studio/writer/caption` | Fa scrivere al modello la descrizione (anche `/lyrics`, `/fix`, `/song`; intestazione `X-Studio: writer`; corpo JSON con `idea`, `language`, `duration`, `instrumental`, `title`, `caption`, `lyrics`). La risposta è a righe JSON: `{"text": …}` mentre scrive, poi `{"done": …}` oppure `{"error": …}` |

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

// Cover: manda una registrazione, falla ascoltare, poi generala in un altro stile
const studio = { "X-Studio": "cover" }, pause = () => new Promise(done => setTimeout(done, 2000));
let heard = await (await fetch(base + "/studio/cover?title=My%20song", {
  method: "POST", headers: { ...studio, "Content-Type": "application/octet-stream" }, body: file
})).json();
const one = base + "/studio/cover/" + heard.cover.id;
await fetch(one + "/listen", { method: "POST", headers: { ...studio, "Content-Type": "application/json" }, body: "{}" });
do { await pause(); heard = await (await fetch(one)).json(); } while (heard.busy);
if (heard.error) throw new Error(heard.error);
// il motore può essere stato spento per l'ascolto: aspetta che torni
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

# Cover: manda una registrazione, falla ascoltare, poi generala in un altro stile
import time
with open("brano.flac", "rb") as source:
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
    # il motore può essere stato spento per l'ascolto: aspetta che torni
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
curl http://127.0.0.1:8780/api/sessions/ID/flac -o brano.flac

# converti un file audio: mandalo, poi prendi il risultato con l'id della risposta
curl -X POST -H "X-Studio: convert" -H "Content-Type: application/octet-stream" --data-binary @brano.flac "http://127.0.0.1:8780/studio/convert?format=mp3&quality=320"
curl "http://127.0.0.1:8780/studio/convert?get=ID" -o brano.mp3

# master di un brano a -14 LUFS con il carattere Pulito ("clean"), poi scarica il master in MP3
curl -X POST -H "X-Studio: master" -H "Content-Type: application/json" -d '{"preset":"clean","loudness":-14}' http://127.0.0.1:8780/studio/master/ID
curl "http://127.0.0.1:8780/studio/master/ID/audio?download=Brano&format=mp3" -o brano-master.mp3

# stem: scarica Demucs una volta, avvia la separazione, seguila, poi scarica lo strumentale
curl -X POST -H "X-Studio: stems" http://127.0.0.1:8780/studio/stems/kit
curl -X POST -H "X-Studio: stems" http://127.0.0.1:8780/studio/stems/ID
curl http://127.0.0.1:8780/studio/stems/ID
curl "http://127.0.0.1:8780/studio/stems/ID/instrumental?download=Brano&format=flac" -o brano-strumentale.flac
# lo stesso con i dodici strumenti di DeFormer (sulla scheda video)
curl -X POST -H "X-Studio: stems" "http://127.0.0.1:8780/studio/stems/ID?model=deformer"

# cover: manda una registrazione, falla ascoltare, leggi testo e spartito con l'id della risposta
curl -X POST -H "X-Studio: cover" -H "Content-Type: application/octet-stream" --data-binary @brano.flac "http://127.0.0.1:8780/studio/cover?title=My%20song"
curl -X POST -H "X-Studio: cover" -H "Content-Type: application/json" -d '{}' http://127.0.0.1:8780/studio/cover/COVER/listen
curl http://127.0.0.1:8780/studio/cover/COVER

# aiuto alla scrittura: scegli uno dei modelli del tuo Ollama, poi fagli scrivere un testo da un'idea
curl -X POST -H "X-Studio: writer" -H "Content-Type: application/json" -d '{"url":"http://127.0.0.1:11434","model":"NOME-DEL-TUO-MODELLO","device":"cpu"}' http://127.0.0.1:8780/studio/writer/settings
curl -N -X POST -H "X-Studio: writer" -H "Content-Type: application/json" -d '{"idea":"una ballata rock sul tornare a casa","language":"Italiano","duration":120}' http://127.0.0.1:8780/studio/writer/lyrics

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

I test coprono la fusione del LoRA (modello di composizione e DiT) su un piccolo modello inventato, i nomi dei LoRA letti da una cartella e la lettura del diario del trainer, e controllano che ogni testo esista in entrambe le lingue. Coprono anche lettura, scrittura e trasposizione delle partiture, le cover (file, controlli, memoria necessaria), le impostazioni del mastering, la forma d'onda, gli stem e l'aiuto alla scrittura, con un Ollama finto. Quelli che richiedono FFmpeg, Demucs o DeFormer vengono saltati se mancano. Nessuno avvia il motore musicale o i modelli di ascolto.

La scelta dei passi di un LoRA sul suono ha un controllo suo, da eseguire con il Python del motore su un piccolo modello inventato (non serve la scheda video): `python -I tests/dit_lora_window_test.py` da `app`. A ogni chiamata del modello controlla quali pesi sono al loro posto.

## Licenza e uso responsabile

Il codice di questo progetto è sotto [Apache License 2.0](LICENSE); i crediti sono in [NOTICE](NOTICE).

Il motore e i pesi di ACE Music V1 Flash non fanno parte di questo progetto e hanno le loro condizioni: la [ACE Music v1 Flash Community License](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE) permette l'uso commerciale entro certi limiti (oltre una soglia di fatturato, o per offrire la generazione di musica come servizio, serve una licenza separata da chi produce il modello). Leggi l'accordo; questo riassunto non è un parere legale. Un modello con un LoRA fuso dentro è un derivato del modello e ricade sotto la stessa licenza. Le sue regole d'uso valgono per quello che generi: tra l'altro, non imitare la voce di un cantante reale e riconoscibile senza il suo consenso, e allena i LoRA solo su musica che hai il diritto di usare.
