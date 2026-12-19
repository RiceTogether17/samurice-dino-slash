# British English practice audio

The 252 word and 44 syllable clips in `uk/` are synthetic speech generated with the [Piper en_GB Alba medium model](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/alba/medium). The voice has a Scottish accent. The [model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_GB/alba/medium/MODEL_CARD) credits the [University of Edinburgh speech dataset](https://datashare.ed.ac.uk/handle/10283/3270), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The clips were synthesised from phonetic transcriptions, trimmed, levelled and compressed. No model or player recordings are included.

The game fetches banks on demand. Each bank holds separate MP3 files, with the bank number, byte offset and byte length in `uk/index.json`. The game uses the existing phoneme recordings for individual sounds. Instructions, sentences and missing whole words can use device speech.

## Replacing recordings

Run `node tools/voice-pack.js` for the recording list. Provide a directory with the listed MP3 paths. The syllable number identifies the sound at that position in the word, counting from one. Use `node tools/voice-pack.js DIRECTORY` with FFmpeg installed to validate and package all takes. Check pronunciations by ear, bump the service worker cache version and run the tests before release.
