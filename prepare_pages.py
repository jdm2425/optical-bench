"""Stage a GitHub Pages release with content-versioned JavaScript and CSS."""

import argparse
import json
from hashlib import sha256
from pathlib import Path
from shutil import copy2, copytree


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Deployment directory, which may contain earlier releases")
    args = parser.parse_args()
    source = Path(__file__).resolve().parent / "dist"
    output = args.output.resolve()
    if output == source or source in output.parents or output in source.parents:
        parser.error("choose a deployment directory separate from dist")

    assets = [source / "bench.css", *sorted((source / "js").glob("*.js"))]
    digest = sha256()
    for asset in assets:
        digest.update(asset.relative_to(source).as_posix().encode() + b"\0")
        digest.update(sha256(asset.read_bytes()).digest())

    index = (source / "index.html").read_text(encoding="utf-8")
    digest.update(index.encode())
    version = digest.hexdigest()[:16]
    release = Path("release-assets") / version
    index = index.replace("</head>", f'  <meta name="optical-bench-release" content="{version}">\n</head>', 1)
    for entry in ("bench.css", "js/editor.js"):
        reference = '"' + entry + '"'
        if index.count(reference) != 1:
            raise ValueError(f"Expected a single reference to {entry} in index.html")
        index = index.replace(reference, '"' + (release / entry).as_posix() + '"')

    copytree(source, output, dirs_exist_ok=True)
    for asset in assets:
        destination = output / release / asset.relative_to(source)
        destination.parent.mkdir(parents=True, exist_ok=True)
        copy2(asset, destination)
    (output / "index.html").write_text(index, encoding="utf-8")
    (output / "release.json").write_text(json.dumps({"version": version}) + "\n", encoding="utf-8")
    print(release.as_posix())


if __name__ == "__main__":
    main()
