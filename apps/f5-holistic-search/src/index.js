// Looker extension entry: connect to the host, run queries through the core API, mount the app.
import { connectExtensionHost, LookerExtensionSDK } from '@looker/extension-sdk';
import { MODEL, EXPLORE, DASHBOARD_ID } from './model.js';
import { createApp } from './app.js';

(async () => {
  document.body.style.margin = '0';
  const root = document.getElementById('extension-root') || document.body;
  try {
    const extensionSDK = await connectExtensionHost();
    const sdk = LookerExtensionSDK.create40Client(extensionSDK);
    const api = {
      async run({ fields, filters = {}, sorts = [], limit = 500 }) {
        return sdk.ok(sdk.run_inline_query({
          result_format: 'json',
          body: { model: MODEL, view: EXPLORE, fields, filters, sorts, limit: String(limit) },
        }));
      },
    };
    const host = {
      openDashboard: () => extensionSDK.openBrowserWindow(`/dashboards/${DASHBOARD_ID}`, '_blank'),
    };
    createApp(root, api, host);
  } catch (e) {
    root.innerHTML = `<pre style="font:13px/1.5 system-ui;color:#C8102E;padding:24px">F5 Holistic Search Pulse could not start:\n${String(e && e.message || e)}</pre>`;
  }
})();
