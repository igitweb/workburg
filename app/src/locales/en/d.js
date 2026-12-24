export default {
  // src/main/cityMap.js (translated where shown: src/main/main.js, and the renderer for its own checks)
  'Ese terreno ya está ocupado.': 'That lot is already taken.',
  'Un edificio necesita una calle al lado.': 'A building needs a road next to it.',
  'Ahí ya hay algo construido.': 'Something is already built there.',
  'Decoración desconocida.': 'Unknown decoration.',
  'Ahí no hay nada que quitar.': 'There is nothing to remove there.',
  'La alcaldía no se puede demoler; puedes moverla.': "The town hall can't be demolished, but you can move it.",
  'Para quitar un edificio usa «Quitar de la ciudad».': 'To remove a building, use “Remove from the city”.',
  'Edificio desconocido.': 'Unknown building.',

  // src/main/boards.js
  'Solo se aceptan imágenes PNG, JPG, GIF o WebP.': 'Only PNG, JPG, GIF or WebP images are accepted.',
  'La imagen pesa más de 15 MB.': 'The image is larger than 15 MB.',

  // src/main/packs.js (the LEEME.txt written into a new sprite pack)
  'Paquete de sprites «{name}» para Workburg.': 'Sprite pack “{name}” for Workburg.',
  'Cada PNG reemplaza una pieza dibujada por código. Píntalos encima, sin cambiar su nombre.':
    'Each PNG replaces a piece drawn by code. Paint over them without changing their names.',
  '1 pixel del PNG = 1 pixel de arte. Puedes cambiar el tamaño del lienzo; si lo haces, ajusta "anchor" en skin.json:':
    '1 PNG pixel = 1 art pixel. You can change the canvas size; if you do, adjust "anchor" in skin.json:',
  'es el pixel (x, y) que toca el piso (el centro del terreno, o la esquina de atrás en los tapetes).':
    "it's the pixel (x, y) that touches the floor (the center of the lot, or the back corner for rugs).",
  'Borra del skin.json las piezas que no quieras reemplazar: esas se siguen dibujando con la skin base.':
    "Delete from skin.json the pieces you don't want to replace: those keep being drawn with the base skin.",
  'Luego, en Workburg, elige este paquete en el selector de skins (🎨).': 'Then, in Workburg, pick this pack in the skin selector (🎨).',

  // src/main/store.js
  Director: 'Director',
  'dirección de {building}': "{building}'s director's office",

  // src/main/files.js
  'Imagen demasiado grande para previsualizar.': 'Image too large to preview.',
  'Archivo binario: ábrelo con su aplicación.': 'Binary file: open it with its app.',

  // src/main/claudeCli.js
  'No se encontró Claude Code dentro de Workburg.': "Claude Code wasn't found inside Workburg.",
  'No se pudo revisar la sesión.': "Couldn't check the session.",

  // src/main/providers.js
  'tu cuenta de Claude (Pro o Max) o Anthropic Console': 'your Claude account (Pro or Max) or Anthropic Console',
  'tu suscripción de ChatGPT (de paga)': 'your ChatGPT subscription (paid)',
  'tu cuenta de Google': 'your Google account',
  'Proveedor de prueba': 'Test provider',
  'una cuenta de mentiras': 'a pretend account',
  'Este proveedor no se puede instalar desde Workburg en esta computadora.': "This provider can't be installed from Workburg on this computer.",
  'No se pudo descargar ({status}).': "Couldn't download ({status}).",
  'La descarga no coincide con la versión verificada. No se instaló nada.': "The download doesn't match the verified version. Nothing was installed.",
  'La instalación terminó, pero no se encontró el agente.': "The installation finished, but the agent wasn't found.",

  // src/main/product.js (GitHub issue title prefix and footer; the labels stay as identifiers)
  '💡 Idea': '💡 Idea',
  '🐞 Error': '🐞 Bug',
  '💬 Otra': '💬 Other',
  '_Enviado desde el botón de sugerencias de Workburg._': '_Sent from the Workburg feedback button._',

  // src/main/agents.js
  'Encargo de {from} (junta): {task}': 'Assignment from {from} (meeting): {task}',
  '(sin resumen)': '(no summary)',
  'No pudo terminar ({reason}).': "Couldn't finish ({reason}).",
  'un agente': 'an agent',
  'Reporte de {agent} ({office}): {summary}': 'Report from {agent} ({office}): {summary}',
  'Reporte de {agent}: {summary}': 'Report from {agent}: {summary}',
  '{agent} no está instalado. Instálalo desde 🧠 Proveedores de IA.': "{agent} isn't installed. Install it from 🧠 AI providers.",
  'asignarle a {target} la tarea «{task}»': 'assign {target} the task “{task}”',

  // src/main/acpSession.js
  'El agente tardó demasiado en contestar.': 'The agent took too long to answer.',
  'leer un archivo': 'read a file',
  'editar un archivo': 'edit a file',
  'borrar un archivo': 'delete a file',
  'mover un archivo': 'move a file',
  'buscar en los archivos': 'search the files',
  'correr un comando': 'run a command',
  'abrir una página web': 'open a web page',
  'pensar un paso': 'think through a step',
  'cambiar de modo': 'switch modes',
  'usar una herramienta': 'use a tool',
  '{provider} no tiene ese modo.': "{provider} doesn't have that mode.",

  // src/main/main.js
  'No hay terrenos libres junto a una calle.': 'There are no free lots next to a road.',
  'Primero instala el agente.': 'Install the agent first.',
};
