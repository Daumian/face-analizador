// 🔎 BuscaCaras — lógica principal
// T1: carga de modelos + selección de referencias y colección.

const EXTENSIONES_IMAGEN = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

const estado = {
  modelosListos: false,
  referencias: [], // File[]
  coleccion: [],   // File[]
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
}

// ---------- Referencias ----------

function esImagen(file) {
  return file.type.startsWith('image/') || EXTENSIONES_IMAGEN.test(file.name);
}

let urlsMiniaturas = [];

function mostrarReferencias(files) {
  const contenedor = $('miniaturas-referencias');

  // Liberamos las URLs de una selección anterior
  urlsMiniaturas.forEach(URL.revokeObjectURL);
  urlsMiniaturas = [];
  contenedor.innerHTML = '';

  for (const file of files) {
    const url = URL.createObjectURL(file);
    urlsMiniaturas.push(url);
    const img = document.createElement('img');
    img.src = url;
    img.alt = file.name;
    img.title = file.name;
    contenedor.appendChild(img);
  }

  const n = files.length;
  let texto = n === 0
    ? 'Todavía no elegimos ninguna.'
    : `${n} foto${n === 1 ? '' : 's'} de referencia.`;
  if (n > 0 && n < 3) texto += ' 💡 Con 3 o más suele andar mejor.';
  $('info-referencias').textContent = texto;
}

$('input-referencias').addEventListener('change', (e) => {
  estado.referencias = [...e.target.files].filter(esImagen);
  mostrarReferencias(estado.referencias);
});

// ---------- Colección ----------

$('input-coleccion').addEventListener('change', (e) => {
  const todos = [...e.target.files];
  estado.coleccion = todos.filter(esImagen);

  const n = estado.coleccion.length;
  const ignorados = todos.length - n;
  let texto = `${n} foto${n === 1 ? '' : 's'} en la colección.`;
  if (ignorados > 0) texto += ` (Ignoramos ${ignorados} archivo${ignorados === 1 ? '' : 's'} que no son imágenes.)`;
  $('info-coleccion').textContent = texto;
});

// ---------- Arranque ----------

cargarModelos();
