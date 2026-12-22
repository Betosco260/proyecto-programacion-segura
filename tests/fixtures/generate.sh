#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p generated
{
  printf '#!/bin/bash\n'
  printf '# %*s\n' 153600 ''
} > generated/04_script_mas_de_100KB.sh
printf '%*s\n' 3145727 '' > generated/05_documento_mas_de_2MB.txt
