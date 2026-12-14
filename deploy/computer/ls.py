#!/usr/bin/env python3
"""List a directory as JSON [{path, name, isDir, size, modifiedAt}]."""
import json, os, sys
from datetime import datetime, timezone

root = sys.argv[1]
out = []
for e in sorted(os.scandir(root), key=lambda e: (not e.is_dir(), e.name.lower())):
    st = e.stat(follow_symlinks=False)
    out.append({
        "path": e.path, "name": e.name, "isDir": e.is_dir(follow_symlinks=False), "size": st.st_size,
        "modifiedAt": datetime.fromtimestamp(st.st_mtime, timezone.utc).isoformat(),
    })
print(json.dumps(out))
