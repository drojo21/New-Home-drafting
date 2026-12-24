// Runs the whole app on this computer with pretend AI and a pretend posting service.
// Nothing is really written by AI and nothing is really posted.
import { startStudio } from '../test/harness.mjs';
const { url } = await startStudio({ port: Number(process.env.PORT) || 8899, directory: '.demo' });
console.log(`Demo running at ${url}  Password: demo-password`);
