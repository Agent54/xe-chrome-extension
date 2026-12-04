// Classic (non-module) script loaded before the Svelte bundle and copied verbatim
// (no build step). It must keep working when the bundle fails to load or crashes
// in browsers with partial extension API support (Orion, Vivaldi), so the page
// always shows errors and offers a raw API dump for debugging.
(function () {
  'use strict';

  var START_TIMEOUT_MS = 4000;
  var errors = [];
  var mounted = false;
  var dumpOutput = null;

  function api() {
    if (typeof chrome !== 'undefined' && chrome) return chrome;
    if (typeof browser !== 'undefined' && browser) return browser;
    return null;
  }

  function describe(value) {
    if (value && value.stack) return String(value.stack);
    if (value && value.message) return String(value.message);
    try {
      return typeof value === 'string' ? value : JSON.stringify(value);
    } catch (_) {
      return String(value);
    }
  }

  function panel() {
    return document.getElementById('boot');
  }

  function button(label, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'margin:0 6px 6px 0;padding:4px 8px;font:inherit;cursor:pointer';
    b.addEventListener('click', onClick);
    return b;
  }

  function line(text) {
    var pre = document.createElement('pre');
    pre.textContent = text;
    pre.style.cssText = 'margin:0 0 6px;white-space:pre-wrap;word-break:break-word';
    return pre;
  }

  function render() {
    var box = panel();
    if (!box) return;
    if (mounted && errors.length === 0) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.style.cssText =
      'padding:12px;font:12px/1.4 ui-monospace,Menlo,monospace;background:#fff;color:#111;' +
      'border-bottom:1px solid #ddd';
    box.textContent = '';

    if (errors.length === 0) {
      box.appendChild(line('Loading…'));
      return;
    }

    box.appendChild(line(mounted ? 'Errors after start:' : 'Extension page failed to start:'));
    for (var i = 0; i < errors.length; i++) box.appendChild(line('• ' + errors[i]));

    var runtime = api() && api().runtime;
    box.appendChild(
      line(
        'location: ' + location.href + '\n' +
          'userAgent: ' + navigator.userAgent + '\n' +
          'extension api: ' + (api() ? Object.keys(api()).sort().join(', ') : 'none') + '\n' +
          'runtime.id: ' + (runtime && runtime.id),
      ),
    );

    box.appendChild(button('Reload', function () { location.reload(); }));
    box.appendChild(button('Raw API dump', rawDump));
    box.appendChild(
      button('Open inspector tab', function () {
        var url = runtime && runtime.getURL ? runtime.getURL('inspector/index.html') : '../inspector/index.html';
        window.open(url, '_blank');
      }),
    );

    dumpOutput = line('');
    box.appendChild(dumpOutput);
  }

  // Tries the promise / synchronous form first, then falls back to a callback for
  // implementations that only support callbacks.
  function call(path, args) {
    return new Promise(function (resolve) {
      var parts = path.split('.');
      var target = api();
      for (var i = 0; i < parts.length - 1; i++) target = target && target[parts[i]];
      var fn = target && target[parts[parts.length - 1]];
      if (typeof fn !== 'function') return resolve({ __unavailable: path + ' is not a function' });

      var result;
      var firstError = null;
      try {
        result = fn.apply(target, args);
      } catch (err) {
        firstError = err;
      }
      if (result && typeof result.then === 'function') {
        result.then(resolve, function (err) { resolve({ __error: describe(err) }); });
        return;
      }
      if (result !== undefined) return resolve(result);

      try {
        fn.apply(target, args.concat(function (value) {
          var lastError = api().runtime && api().runtime.lastError;
          resolve(lastError ? { __error: describe(lastError) } : value);
        }));
      } catch (err) {
        resolve({ __error: describe(firstError || err) });
      }
    });
  }

  function rawDump() {
    if (dumpOutput) dumpOutput.textContent = 'Collecting…';
    Promise.all([
      call('runtime.getManifest', []),
      call('permissions.getAll', []),
      call('tabs.query', [{}]),
      call('windows.getAll', [{ populate: true }]),
    ]).then(function (r) {
      var dump = { manifest: r[0], permissions: r[1], tabs: r[2], windows: r[3] };
      if (dumpOutput) dumpOutput.textContent = JSON.stringify(dump, null, 2);
    });
  }

  function report(kind, detail) {
    errors.push(kind + ': ' + describe(detail));
    render();
  }

  window.addEventListener(
    'error',
    function (event) {
      var target = event.target;
      if (target && target !== window && (target.src || target.href)) {
        report('resource failed to load', target.src || target.href);
      } else {
        report('error', (event.error && event.error.stack) || event.message + ' @ ' + event.filename + ':' + event.lineno);
      }
    },
    true,
  );

  window.addEventListener('unhandledrejection', function (event) {
    report('unhandled rejection', event.reason);
  });

  window.__xeBoot = {
    mounted: function () {
      mounted = true;
      render();
    },
    report: report,
  };

  document.addEventListener('DOMContentLoaded', render);

  setTimeout(function () {
    if (!mounted) report('timeout', 'app did not start within ' + START_TIMEOUT_MS / 1000 + 's');
  }, START_TIMEOUT_MS);
})();
