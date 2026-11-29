// Videoclub 3D: sólo se descarga (Three.js incluido) la primera vez que alguien lo abre
window.videoclub = {
  open: ctx => import('/web/vc/videoclub.js').then(m => m.open(ctx))
};
