// 🔎 BuscaCaras — lógica principal
// T1: carga de modelos + selección de referencias y colección.
// T2: indexado (detectar caras y calcular descriptores) con progreso.

const EXTENSIONES_IMAGEN = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const LADO_MAXIMO = 1024; // achicamos las fotos grandes antes de detectar
const OPCIONES_DETECCION = () => new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 });

const estado = {
  modelosListos: false,
  referencias: [],    // File[]
  coleccion: [],      // File[]
  descriptoresRef: [], // Float32Array[] (una cara por referencia)
  caras: [],          // { archivo: File, ruta, recuadro: {x,y,width,height}, descriptor }
  procesando: false,
  cancelar: false,
};

const $ = (id) => document.getElementById(id);

// ---------- Modelos ----------

// Los pesos vienen embebidos en models/*.js (window.MODELOS) para que la app
// funcione abriendo index.html con doble click, sin servidor.
function cargarRed(red, nombre) {
  const modelo = window.MODELOS && window.MODELOS[nombre];
  if (!modelo) throw new Error(`Falta el archivo models/${nombre}.js`);
  const binario = Uint8Array.from(atob(modelo.datos), (c) => c.charCodeAt(0));
  const mapaPesos = faceapi.tf.io.decodeWeights(binario.buffer, modelo.pesos);
  red.loadFromWeightMap(mapaPesos);
  delete window.MODELOS[nombre]; // liberamos el texto base64
}

async function cargarModelos() {
  const etiqueta = $('estado-modelos');
  try {
    // Preferimos WebGL (GPU); si no está, TF.js cae solo a otro backend.
    try {
      await faceapi.tf.setBackend('webgl');
    } catch (e) {
      console.warn('WebGL no disponible, seguimos con el backend por defecto', e);
    }
    await faceapi.tf.ready();

    cargarRed(faceapi.nets.ssdMobilenetv1, 'ssd_mobilenetv1_model');
    cargarRed(faceapi.nets.faceLandmark68Net, 'face_landmark_68_model');
    cargarRed(faceapi.nets.faceRecognitionNet, 'face_recognition_model');

    estado.modelosListos = true;
    etiqueta.textContent = `Modelos listos ✅ (backend: ${faceapi.tf.getBackend()})`;
    etiqueta.className = 'estado listo';
  } catch (err) {
    console.error('Error cargando modelos:', err);
    etiqueta.textContent = `❌ No pudimos cargar los modelos: ${err.message}`;
    etiqueta.className = 'estado error';
  }
  actualizarBoton();
}

// ---------- Imágenes ----------

function esImagen(file) {
  return file.type.startsWith('image/') || EXTENSIONES_IMAGEN.test(file.name);
}

// Lee un archivo y lo devuelve en un canvas de como máximo LADO_MAXIMO px,
// junto con la escala para volver a las medidas originales.
async function cargarImagen(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const original = { width: bitmap.width, height: bitmap.height };
  bitmap.close(); // liberamos memoria
  return { canvas, escala, original };
}

async function detectarCaras(file) {
  const { canvas, escala } = await cargarImagen(file);
  const detecciones = await faceapi
    .detectAllFaces(canvas, OPCIONES_DETECCION())
    .withFaceLandmarks()
    .withFaceDescriptors();
  canvas.width = canvas.height = 0; // liberamos el canvas
  return detecciones.map((d) => {
    const b = d.detection.box;
    return {
      recuadro: { x: b.x / escala, y: b.y / escala, width: b.width / escala, height: b.height / escala },
      descriptor: d.descriptor,
      confianza: d.detection.score,
    };
  });
}

const esperarPintado = () => new Promise((r) => setTimeout(r, 0));

// ---------- Referencias ----------

let urlsMiniaturas = [];

function mostrarReferencias(files) {
  const contenedor = $('miniaturas-referencias');

  // Liberamos las URLs de una selección anterior
  urlsMiniaturas.forEach(URL.revokeObjectURL);
  urlsMiniaturas = [];
  contenedor.innerHTML = '';

  files.forEach((file, i) => {
    const url = URL.createObjectURL(file);
    urlsMiniaturas.push(url);
    const div = document.createElement('div');
    div.className = 'mini';
    div.id = `ref-${i}`;
    const img = document.createElement('img');
    img.src = url;
    img.alt = file.name;
    img.title = file.name;
    const marca = document.createElement('span');
    marca.className = 'marca';
    div.append(img, marca);
    contenedor.appendChild(div);
  });

  const n = files.length;
  let texto = n === 0
    ? 'Todavía no elegimos ninguna.'
    : `${n} foto${n === 1 ? '' : 's'} de referencia.`;
  if (n > 0 && n < 3) texto += ' 💡 Con 3 o más suele andar mejor.';
  $('info-referencias').textContent = texto;
}

function marcarReferencia(i, emoji, mensaje) {
  const div = $(`ref-${i}`);
  if (!div) return;
  div.querySelector('.marca').textContent = emoji;
  div.title = mensaje;
}

$('input-referencias').addEventListener('change', (e) => {
  estado.referencias = [...e.target.files].filter(esImagen);
  estado.descriptoresRef = [];
  mostrarReferencias(estado.referencias);
  actualizarBoton();
});

// ---------- Colección ----------

$('input-coleccion').addEventListener('change', (e) => {
  const todos = [...e.target.files];
  estado.coleccion = todos.filter(esImagen);
  estado.caras = [];

  const n = estado.coleccion.length;
  const ignorados = todos.length - n;
  let texto = `${n} foto${n === 1 ? '' : 's'} en la colección.`;
  if (ignorados > 0) texto += ` (Ignoramos ${ignorados} archivo${ignorados === 1 ? '' : 's'} que no son imágenes.)`;
  $('info-coleccion').textContent = texto;
  actualizarBoton();
});

// ---------- Indexado (T2) ----------

function actualizarBoton() {
  const boton = $('boton-analizar');
  const listo = estado.modelosListos && estado.referencias.length > 0 && estado.coleccion.length > 0;
  boton.disabled = !listo || estado.procesando;
  $('boton-cancelar').hidden = !estado.procesando;
  $('ayuda-analizar').textContent = !estado.modelosListos
    ? 'Esperando que carguen los modelos…'
    : !listo
      ? 'Primero elegimos las fotos de referencia y la carpeta 👆'
      : '';
}

function mostrarProgreso(texto, hechos, total) {
  $('progreso').hidden = false;
  $('barra').style.width = total ? `${(100 * hechos) / total}%` : '0%';
  $('texto-progreso').textContent = texto;
}

const formatoTiempo = (seg) =>
  seg < 60 ? `${Math.round(seg)} s` : `${Math.floor(seg / 60)} min ${Math.round(seg % 60)} s`;

async function procesarReferencias() {
  estado.descriptoresRef = [];
  const avisos = [];
  for (let i = 0; i < estado.referencias.length; i++) {
    if (estado.cancelar) return avisos;
    const file = estado.referencias[i];
    mostrarProgreso(`Analizando referencias: ${i + 1} / ${estado.referencias.length}`, i, estado.referencias.length);
    await esperarPintado();
    try {
      const caras = await detectarCaras(file);
      if (caras.length === 0) {
        marcarReferencia(i, '❌', 'No encontramos ninguna cara');
        avisos.push(`❌ "${file.name}": no encontramos ninguna cara, la salteamos.`);
        continue;
      }
      // Si hay varias, nos quedamos con la más grande (suele ser la protagonista)
      const cara = caras.reduce((a, b) =>
        a.recuadro.width * a.recuadro.height >= b.recuadro.width * b.recuadro.height ? a : b);
      estado.descriptoresRef.push(cara.descriptor);
      if (caras.length > 1) {
        marcarReferencia(i, '⚠️', `Hay ${caras.length} caras; usamos la más grande`);
        avisos.push(`⚠️ "${file.name}": hay ${caras.length} caras, usamos la más grande. Mejor usar fotos donde salga sola la persona.`);
      } else {
        marcarReferencia(i, '✅', 'Cara encontrada');
      }
    } catch (err) {
      console.error(file.name, err);
      marcarReferencia(i, '❌', 'No pudimos leer la imagen');
      avisos.push(`❌ "${file.name}": no pudimos leer la imagen.`);
    }
  }
  return avisos;
}

async function procesarColeccion() {
  estado.caras = [];
  const total = estado.coleccion.length;
  const resumen = { fotos: 0, conCaras: 0, sinCaras: 0, errores: 0 };
  const inicio = performance.now();

  for (let i = 0; i < total; i++) {
    if (estado.cancelar) break;
    const file = estado.coleccion[i];
    const ruta = file.webkitRelativePath || file.name;

    const transcurrido = (performance.now() - inicio) / 1000;
    let texto = `Analizando colección: ${i} / ${total} fotos`;
    if (i > 0) {
      const porFoto = transcurrido / i;
      texto += ` · ${porFoto.toFixed(1)} s/foto · faltan ~${formatoTiempo(porFoto * (total - i))}`;
    }
    mostrarProgreso(texto, i, total);
    await esperarPintado();

    try {
      const caras = await detectarCaras(file);
      for (const cara of caras) estado.caras.push({ archivo: file, ruta, ...cara });
      if (caras.length) resumen.conCaras++; else resumen.sinCaras++;
    } catch (err) {
      console.error(ruta, err);
      resumen.errores++;
    }
    resumen.fotos++;
  }

  resumen.segundos = (performance.now() - inicio) / 1000;
  return resumen;
}

async function analizar() {
  estado.procesando = true;
  estado.cancelar = false;
  actualizarBoton();
  $('resumen').innerHTML = '';

  const avisos = await procesarReferencias();
  let resumen = null;
  if (!estado.cancelar && estado.descriptoresRef.length > 0) {
    resumen = await procesarColeccion();
  }

  estado.procesando = false;
  actualizarBoton();
  mostrarResumen(avisos, resumen);
}

function mostrarResumen(avisos, r) {
  const lineas = [...avisos];
  if (estado.descriptoresRef.length === 0 && !estado.cancelar) {
    lineas.push('😕 No encontramos caras en ninguna referencia. Probemos con fotos donde la cara se vea de frente y grande.');
  }
  if (r) {
    lineas.push(
      `${estado.cancelar ? '⏹️ Cancelado' : '✅ Listo'}: analizamos ${r.fotos} foto${r.fotos === 1 ? '' : 's'} ` +
      `en ${formatoTiempo(r.segundos)} y encontramos ${estado.caras.length} cara${estado.caras.length === 1 ? '' : 's'}.`,
      `📸 ${r.conCaras} con caras · 🫥 ${r.sinCaras} sin caras` + (r.errores ? ` · ❌ ${r.errores} no se pudieron leer` : ''),
      `👤 Referencias útiles: ${estado.descriptoresRef.length} de ${estado.referencias.length}.`,
    );
  }
  if (estado.cancelar) {
    mostrarProgreso('⏹️ Cancelado', 0, 0);
  } else if (r) {
    mostrarProgreso(`Analizamos ${r.fotos} / ${r.fotos} fotos`, 1, 1);
  }
  $('resumen').innerHTML = lineas.map((l) => `<p>${escaparHtml(l)}</p>`).join('');
}

function escaparHtml(texto) {
  const div = document.createElement('div');
  div.textContent = texto;
  return div.innerHTML;
}

$('boton-analizar').addEventListener('click', analizar);
$('boton-cancelar').addEventListener('click', () => { estado.cancelar = true; });

// ---------- Arranque ----------

actualizarBoton();
cargarModelos();
