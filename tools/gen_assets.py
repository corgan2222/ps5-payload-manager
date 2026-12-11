#!/usr/bin/env python3
import sys
import os
import re

def generate_c_array(input_file, output_file, array_name):
    if not os.path.exists(input_file):
        print(f"Error: {input_file} not found. Did you run 'npm run build'?")
        sys.exit(1)

    with open(input_file, 'rb') as f:
        data = f.read()

    # The page title and the manifest's build hash are filled in by the Makefile's
    # header rules; an ELF built from an unfilled asset would show the placeholder
    # as its title, or serve the same manifest for every build.
    left = sorted({m.decode() for m in re.findall(rb"\[\[[A-Z_]{3,}\]\]", data)})
    if left:
        print(f"Error: {input_file} still contains {', '.join(left)}. "
              "Build the ELF with make, whose header rules fill these in.")
        sys.exit(1)
    # A carriage return in the title comes from a version read off a Windows checkout.
    title = re.search(rb"<title>(.*?)</title>", data, re.S)
    if title and re.search(rb"[\x00-\x1f]", title.group(1)):
        print(f"Error: the page title in {input_file} contains a control character: {title.group(1)!r}")
        sys.exit(1)

    with open(output_file, 'w') as f:
        f.write(f"/* Auto-generated from {input_file} */\n")
        f.write(f"#ifndef ASSETS_{array_name.upper()}_H\n")
        f.write(f"#define ASSETS_{array_name.upper()}_H\n\n")
        f.write(f"const unsigned char assets_{array_name}[] = {{\n")
        
        # Write data in hex format
        for i, byte in enumerate(data):
            if i % 12 == 0:
                f.write("\n    ")
            f.write(f"0x{byte:02x}, ")
        
        f.write("\n};\n\n")
        f.write(f"const unsigned int assets_{array_name}_len = {len(data)};\n\n")
        f.write(f"#endif\n")

if __name__ == "__main__":
    if len(sys.argv) < 4:
        print("Usage: gen_assets.py <input> <output> <name>")
        sys.exit(1)
    
    generate_c_array(sys.argv[1], sys.argv[2], sys.argv[3])
