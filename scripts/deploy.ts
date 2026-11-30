import { deploymentConfig } from '../src/config/deploy.config.js';
import { deploy } from './deployment.js';
try {
  const result = await deploy(deploymentConfig());
  console.info(`Production deployment ready: ${result.url ?? result.id}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Deployment failed');
  process.exitCode = 1;
}
