// Guarda archivos en el repo de GitHub en un solo commit. Railway publica solo
// desde main, así que el cambio queda permanente y sobrevive a los reinicios.
// Necesita GITHUB_TOKEN (token fine-grained con permiso "Contents: Read and write"
// sobre este repo). Opcionales: GITHUB_REPO y GITHUB_BRANCH.
const REPO = process.env.GITHUB_REPO || 'lautarobustos/cotizador-factumplast';
const RAMA = process.env.GITHUB_BRANCH || 'main';

const configurado = () => Boolean(process.env.GITHUB_TOKEN);

async function api(metodo, ruta, cuerpo) {
  const res = await fetch(`https://api.github.com/repos/${REPO}${ruta}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'cotizador-factumplast',
      'Content-Type': 'application/json',
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const datos = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${datos.message || 'error'}`);
  return datos;
}

// archivos: { 'precios.json': 'contenido', ... }
async function guardar(archivos, mensaje) {
  const ref = await api('GET', `/git/ref/heads/${RAMA}`);
  const padre = await api('GET', `/git/commits/${ref.object.sha}`);
  const arbol = await api('POST', '/git/trees', {
    base_tree: padre.tree.sha,
    tree: Object.entries(archivos).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })),
  });
  const commit = await api('POST', '/git/commits', { message: mensaje, tree: arbol.sha, parents: [ref.object.sha] });
  await api('PATCH', `/git/refs/heads/${RAMA}`, { sha: commit.sha });
  return commit.html_url;
}

module.exports = { guardar, configurado };
