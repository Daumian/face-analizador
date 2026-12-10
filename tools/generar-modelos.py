"""Convierte los modelos de face-api (.json + .bin) en archivos .js
para que la app funcione abriendo index.html con doble click (file://),
sin servidor. Uso:

    python tools/generar-modelos.py <carpeta con los .json y .bin> models/

Los .json/.bin salen de la carpeta model/ del paquete npm @vladmandic/face-api.
"""
import base64, json, sys, pathlib

MODELOS = ["ssd_mobilenetv1_model", "face_landmark_68_model", "face_recognition_model"]

origen, destino = map(pathlib.Path, sys.argv[1:3])
destino.mkdir(parents=True, exist_ok=True)
for nombre in MODELOS:
    manifest = json.loads((origen / f"{nombre}-weights_manifest.json").read_text())
    pesos = []
    datos = b""
    for grupo in manifest:
        pesos += grupo["weights"]
        for ruta in grupo["paths"]:
            datos += (origen / ruta).read_bytes()
    js = (
        "// Generado por tools/generar-modelos.py, no editar a mano.\n"
        "window.MODELOS = window.MODELOS || {};\n"
        f"window.MODELOS[{json.dumps(nombre)}] = {{\n"
        f"  pesos: {json.dumps(pesos)},\n"
        f"  datos: \"{base64.b64encode(datos).decode()}\"\n"
        "};\n"
    )
    (destino / f"{nombre}.js").write_text(js)
    print(nombre, len(js) // 1024, "KB")
