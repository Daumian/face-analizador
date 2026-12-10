# 🔎 BuscaCaras

App web 100% local para encontrar en qué fotos de una colección aparece una persona, a partir de varias fotos de referencia de su rostro.

Todo corre en el navegador: **ninguna imagen sale de la compu**. No hay servidor ni APIs externas: todo vive en **una sola carpeta** (la librería en `lib/` y los modelos en `models/`) y se abre con **doble click en `index.html`**, sin internet.

> ⚠️ **Uso responsable:** pensada para colecciones propias (fotos personales, archivo familiar, eventos con consentimiento). Los datos biométricos son datos personales sensibles (Ley 25.326 en Argentina, GDPR en Europa). No la usamos para identificar desconocidos ni sobre fotos ajenas scrapeadas.

---

## ✨ Qué hace

1. Subimos **varias fotos de referencia** de la persona que buscamos (3 a 10 ideal, con distintos ángulos y luces).
2. Elegimos una **carpeta con la colección** de fotos.
3. La app detecta todas las caras de la colección y las compara con las referencias.
4. Nos muestra **en qué fotos aparece**, ordenadas por parecido, con la cara recuadrada.

---

## 🧠 Cómo funciona

```
Foto ──► Detectar caras ──► Descriptor (vector de 128 números) ──► Comparar distancias
```

- **Detección:** encuentra dónde hay caras en la imagen (recuadros).
- **Descriptor:** cada cara se convierte en un vector de 128 números. Si son de la misma persona, los vectores quedan cerca.
- **Comparación:** para cada cara de la colección calculamos la **distancia euclidiana** contra *cada* referencia y nos quedamos con la **menor**.
  - Si `distancia < umbral` (por defecto **0.55**), hay match ✅.
  - Más bajo = más estricto (menos falsos positivos, se escapan algunas fotos).
  - Más alto = más laxo (encuentra más, pero se cuela algún parecido).

¿Por qué la *menor* distancia y no el promedio? Porque así cada referencia cubre un caso distinto (perfil, anteojos, otra luz) y no se "diluyen" entre sí.

---

## 🛠️ Stack

| Pieza | Qué usamos |
|---|---|
| UI | HTML + CSS + JS vanilla |
| Reconocimiento facial | [`@vladmandic/face-api`](https://github.com/vladmandic/face-api) v1.7.15 (fork mantenido de face-api.js, sobre TensorFlow.js), copiado en `lib/` |
| Modelos | `ssdMobilenetv1` (detección), `faceLandmark68Net` (puntos de la cara), `faceRecognitionNet` (descriptor), embebidos como `.js` en `models/` (~16 MB) para que carguen sin servidor |
| Cache | IndexedDB (para no reprocesar la colección cada vez) |

---

## 📁 Estructura

```
face-analizador/
├── index.html      # UI: inputs, progreso, resultados
├── style.css       # estilos
├── app.js          # lógica: carga de modelos, indexado, búsqueda
├── db.js           # helpers de IndexedDB (T4)
├── lib/            # face-api.js (incluye TensorFlow.js)
├── models/         # pesos de los 3 modelos, como .js
├── tools/          # script que genera models/*.js
└── README.md
```

---

## 🚀 Cómo correrlo

1. Bajamos la carpeta del proyecto (en GitHub: **Code → Download ZIP**, y la descomprimimos).
2. Doble click en `index.html` → se abre en el navegador.
3. ¡Listo! Usamos Chrome o Edge, que son los que soportan bien la selección de carpetas.

No hace falta internet ni instalar nada. Los modelos tardan unos segundos en cargar la primera vez.

> 🛠️ ¿Por qué los modelos son `.js` y no `.bin`? Porque abriendo la página con doble click (`file://`) el navegador no deja leer archivos con `fetch`, pero sí cargar scripts. Si algún día actualizamos los modelos, se regeneran con `python tools/generar-modelos.py <carpeta con .json y .bin> models/`.

---

## 🗺️ Plan de trabajo

Vamos de a una tarea y no pasamos a la siguiente hasta que la anterior funcione.

### T{1/4} — Base y carga de modelos
- [x] `index.html` con dos zonas: **Referencias** (`<input type="file" multiple accept="image/*">`) y **Colección** (`<input type="file" webkitdirectory>`).
- [x] Cargar `face-api` y los 3 modelos; mostrar "Modelos listos ✅".
- [x] Mostrar miniaturas de las referencias y la cantidad de fotos de la colección.

**Listo cuando:** cargan los modelos sin errores en consola y vemos las miniaturas.

### T{2/4} — Indexado con progreso
- [x] Para cada referencia: detectar **una** cara y guardar su descriptor (avisar si no encuentra cara o encuentra varias).
- [x] Para cada foto de la colección: detectar **todas** las caras y guardar `{archivo, recuadro, descriptor}`.
- [x] Barra de progreso + contador ("123 / 840 fotos, 1.2 s/foto").
- [x] Procesar de a una foto y liberar memoria (canvas temporales y `ImageBitmap.close()`) para no colgar el navegador.
- [x] Achicar las imágenes grandes antes de detectar (ej. máx. 1024 px de lado) para ganar velocidad.

**Listo cuando:** indexa una carpeta de prueba de ~50 fotos sin trabarse.

### T{3/4} — Búsqueda y resultados
- [ ] Comparar cada cara de la colección contra todas las referencias (`faceapi.euclideanDistance`) y quedarnos con la menor.
- [ ] Filtrar por umbral y ordenar de menor a mayor distancia.
- [ ] Grilla de resultados: miniatura, cara recuadrada, nombre del archivo y % de parecido.
- [ ] Click en un resultado → verla en grande.

**Listo cuando:** probamos con fotos nuestras y aparecen las correctas arriba de todo.

### T{4/4} — Cache y ajustes
- [ ] Guardar los descriptores en IndexedDB usando como clave `nombre + tamaño + fecha de modificación`.
- [ ] Al volver a elegir la misma carpeta, reprocesar solo las fotos nuevas.
- [ ] Slider de umbral que refiltre en vivo sin reindexar.
- [ ] Botón "Exportar resultados" (lista de archivos en `.txt` o `.csv`).

**Listo cuando:** la segunda búsqueda sobre la misma carpeta es instantánea ⚡

---

## 🐢 Rendimiento esperado

En una PC modesta con gráfica integrada:
- ~1 a 3 segundos por foto en el indexado (depende del tamaño y la cantidad de caras).
- Cientos de fotos: unos minutos. Miles: conviene dejarlo corriendo.
- La búsqueda, una vez indexado, es prácticamente instantánea.

Tips: usar el backend `webgl` de TensorFlow.js, achicar las imágenes y cerrar pestañas pesadas.

---

## 🚧 Limitaciones conocidas

- Caras muy chicas (gente al fondo), muy de perfil, tapadas o borrosas → se escapan.
- Hermanos, mellizos o gente muy parecida → puede haber falsos positivos; ajustar el umbral.
- Fotos muy viejas o de baja calidad → menor precisión.
- Bebés y niños chicos cambian mucho con los años; conviene usar referencias de una edad parecida.

---

## 💡 Ideas para después

- Agrupar automáticamente todas las caras de la colección por persona (clustering), estilo Google Fotos.
- Etiquetar personas y guardar sus "perfiles" de referencia.
- Leer la fecha EXIF para ordenar los resultados por fecha.
- Versión Python (InsightFace + FAISS) para colecciones enormes.
