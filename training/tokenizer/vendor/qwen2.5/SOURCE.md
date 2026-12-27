# Qwen2.5 tokenizer files

These files are the official Qwen2.5 tokenizer artifacts used for local
encode/decode measurement. They are not RIKE-AI original weights.

- Publisher: Qwen / Alibaba Cloud
- Source repositories:
  - `Qwen/Qwen2.5-1.5B-Instruct`
  - `Qwen/Qwen2.5-7B-Instruct`
- License: Apache License 2.0
- Files kept here:
  - `tokenizer.json`
  - `tokenizer_config.json`
- Download date: 2026-12-28
- Download method: `huggingface_hub.hf_hub_download` of tokenizer files only
- Model weights: not downloaded
- Inference API: not used

On 2026-12-28 the 1.5B-Instruct and 7B-Instruct copies of `tokenizer.json`,
`tokenizer_config.json`, `vocab.json`, and `merges.txt` had identical SHA-256
hashes. Only the 1.5B-Instruct files are stored here.

Measured SHA-256:

- `tokenizer.json`: `c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539`
- `tokenizer_config.json`: `5b5d4f65d0acd3b2d56a35b56d374a36cbc1c8fa5cf3b3febbbfabf22f359583`

Measured sizes:

- `tokenizer.json`: 7031645 bytes
- `tokenizer_config.json`: 7305 bytes

Do not treat these files as a trained RIKE-AI tokenizer.
