// Loads the game and shows a readable message if anything fails to start.
function fail(err) {
  const box = document.getElementById('error');
  box.hidden = false;
  box.textContent = `The game failed to start: ${err && err.message ? err.message : err}. ` +
    'Run "npm install", then "npm start", and open http://localhost:3000. Details are in the browser console (F12).';
  console.error(err);
}
import('./main.js').catch(fail);
