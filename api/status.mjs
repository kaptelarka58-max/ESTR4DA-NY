import { vercelEndpoint } from '../lib/release.mjs';

export default {
    fetch(request) {
        return vercelEndpoint(request, '/status');
    },
};
