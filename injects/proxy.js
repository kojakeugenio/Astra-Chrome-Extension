/**
 * FB Toolkit — Proxy Injection Script (Upgraded)
 * Injected into the MAIN world at document_start.
 * Uses synchronous settings hydration, export wrapping, behavioral signature
 * matching, and network-level fallbacks for resilient privacy protection.
 */
(function () {
    'use strict';

    if (window.__fb_toolkit_proxy_loaded) return;
    window.__fb_toolkit_proxy_loaded = true;

    // ── 1. Synchronous Settings Hydration (Eliminates document_start race) ────
    const CACHE_KEY = '__fb_toolkit_settings_cache';
    if (!window.fb_toolkit) {
        try {
            const cached = localStorage.getItem(CACHE_KEY);
            if (cached) {
                window.fb_toolkit = JSON.parse(cached);
            }
        } catch (e) {
            // Ignore storage errors
        }
    }

    if (!window.__fb_toolkit_icon_url && document.documentElement?.dataset?.fbToolkitIconUrl) {
        window.__fb_toolkit_icon_url = document.documentElement.dataset.fbToolkitIconUrl;
    }

    window.addEventListener('message', (event) => {
        if (event.source !== window) return;
        const data = event.data;
        if (data?.__fbToolkit === true && data.type === 'SYNC_SETTINGS' && data.settings) {
            window.fb_toolkit = data.settings;
        }
    });

    function isPrivacyEnabled(flag) {
        return Boolean(window?.fb_toolkit?.unseen?.[flag]?.enable);
    }

    // ── 2. Obfuscated String Decoder ──────────────────────────────────────────
    function looksLikeReadableModuleName(name) {
        const readablePatterns = [
            /^Wmi/,
            /^MW/,
            /^LS/,
            /^Comet/,
            /^Base/,
            /^Relay/,
            /^Polaris/,
            /^MWP/,
            /^use/,
            /^react$/,
            /^cr:\d+/,
            /^__debug$/,
            /^Async$/,
            /^Bootloader$/,
            /^CurrentUser$/,
            /^DTSG$/,
            /^DynamicUFIReactionTypes$/,
            /^Env$/,
            /^ErrorPubSub$/,
            /^I64$/,
            /^Lexical$/,
            /^entrypoint$/,
            /^ReQLSuspense$/,
            /^RunComet$/,
            /^SprinkleConfig$/,
            /^WebPixelRatio$/,
            /^XHRRequest$/,
            /^cometAsyncFetch$/,
            /^getAsyncParams$/,
            /^ifRequired$/,
            /^normalizeCometRouterUrl$/,
            /^queryMWLSOtherParticipantContact$/
        ];

        const readablePrefix =
            name.startsWith('relay') ||
            name.startsWith('fb') ||
            name.startsWith('graphql') ||
            name.startsWith('use') ||
            name.startsWith('I64');

        const lower = name.toLowerCase();
        return (
            readablePrefix ||
            lower.includes('react') ||
            lower.includes('.bs') ||
            readablePatterns.some((re) => re.test(name))
        );
    }

    function decodeStr(s) {
        if (looksLikeReadableModuleName(s)) {
            return s;
        }

        const decoded = s
            .split('')
            .reverse()
            .map((c) => String.fromCharCode(c.charCodeAt(0) - 1))
            .join('');

        return decoded.split('|')[0];
    }

    // ── 3. Function & Export Wrapping Utilities ───────────────────────────────
    window.__fnCache = window.__fnCache || {};
    const commentRegex = /(\/\/.*$)|(\/\*[\s\S]*?\*\/)/gm;
    const argsRegex = /([^\s,]+)/g;

    function createFnFromString(fnStr) {
        const body = fnStr.slice(fnStr.indexOf('{') + 1, fnStr.lastIndexOf('}')) || '';
        const cleaned = fnStr.replace(commentRegex, '');
        const argsMatch = cleaned.slice(cleaned.indexOf('(') + 1, cleaned.indexOf(')')).match(argsRegex) || [];

        const id = 'id_' + crypto.randomUUID();
        const code = `window['__fnCache']["${id}"]= function(${argsMatch}){${body}}`;
        const script = document.createElement('script');
        try { script.appendChild(document.createTextNode(code)); } catch (e) { script.text = code; }
        const head = document.getElementsByTagName('head')[0] || document.documentElement;
        head.appendChild(script);
        head.removeChild(script);
        return window.__fnCache[id];
    }

    function wrapFunction(original, replacement) {
        if (original.__fbToolkitWrapped) return original;
        const props = Object.getOwnPropertyNames(original);
        const wrapped = function (...args) { return replacement.apply(this, args); };
        props.forEach(p => {
            if (p.startsWith('__')) {
                Object.defineProperty(wrapped, p, {
                    value: original[p], writable: false, enumerable: false, configurable: true
                });
            }
        });
        Object.defineProperty(wrapped, '__fbToolkitWrapped', { value: true });
        return wrapped;
    }

    function wrapModuleExport(fnArgs, wrapperFactory) {
        if (!fnArgs[4]?.exports) return;
        const exp = fnArgs[4].exports;
        if (typeof exp.default === 'function') {
            exp.default = wrapperFactory(exp.default);
        } else if (typeof exp === 'function') {
            fnArgs[4].exports = wrapperFactory(exp);
        }
    }

    // ── 4. Module System Hooks ────────────────────────────────────────────────
    const moduleStringReplacements = {};
    const moduleExportListeners = {};
    const processedModules = new Set();

    function registerStringReplacement(encodedName, replacementFn, options) {
        const opts = Object.assign({ order: 10, skipOthers: false }, options);
        const moduleName = decodeStr(encodedName);
        moduleStringReplacements[moduleName] = moduleStringReplacements[moduleName] || [];
        moduleStringReplacements[moduleName].push({ options: opts, replacement: replacementFn });
    }

    function registerExportListener(encodedName, callback) {
        const moduleName = decodeStr(encodedName);
        moduleExportListeners[moduleName] = moduleExportListeners[moduleName] || [];
        moduleExportListeners[moduleName].push(callback);
    }

    // ── 5. Core __d Proxy with Behavioral Signature Matching ──────────────────
    function processModuleArgs(args) {
        let [name, , factory] = args;
        if (typeof name !== 'string' || processedModules.has(name)) return args;
        processedModules.add(name);

        const sourceStr = typeof factory === 'function' ? factory.toString() : '';

        // A. Dynamic Read-Receipt Matching (by module name OR behavioral signature)
        const isReadReceiptModule =
            /Mark.*Thread.*Read/i.test(name) ||
            sourceStr.includes('"markThreadRead"') ||
            sourceStr.includes('wmiMessengerMarkThreadRead');

        if (isReadReceiptModule && !moduleExportListeners[name]) {
            registerExportListener(name, (fnArgs) => {
                const exp = fnArgs[4]?.exports;
                if (!exp) return;

                const makeReadBlocker = (orig) => wrapFunction(orig, function (...callArgs) {
                    if (isPrivacyEnabled('DISABLE_READ')) {
                        const lastArg = callArgs[callArgs.length - 1];
                        if (lastArg && typeof lastArg.resolve === 'function') {
                            return lastArg.resolve([]);
                        }
                        return Promise.resolve([]);
                    }
                    return orig.apply(this, callArgs);
                });

                if (typeof exp.default === 'function') {
                    exp.default = makeReadBlocker(exp.default);
                } else if (typeof exp === 'function') {
                    fnArgs[4].exports = makeReadBlocker(exp);
                } else if (typeof exp === 'object') {
                    // Wrap named exports (e.g., WmiMessengerSendPublicApi methods)
                    for (const key of Object.keys(exp)) {
                        if (typeof exp[key] === 'function' && /mark.*read/i.test(key)) {
                            exp[key] = makeReadBlocker(exp[key]);
                        }
                    }
                }
            });
        }

        // B. Dynamic Typing Indicator Matching
        const isTypingModule =
            /SendTypingIndicator/i.test(name) ||
            sourceStr.includes('sendChatStateFromComposer');

        if (isTypingModule && !moduleExportListeners[name] && !moduleStringReplacements[name]) {
            registerExportListener(name, (fnArgs) => {
                const exp = fnArgs[4]?.exports;
                if (!exp) return;

                const makeTypingBlocker = (orig) => wrapFunction(orig, function (...callArgs) {
                    if (isPrivacyEnabled('DISABLE_TYPING')) {
                        if (typeof callArgs[2] === 'boolean') {
                            callArgs[2] = false;
                            return orig.apply(this, callArgs);
                        }
                        return Promise.resolve();
                    }
                    return orig.apply(this, callArgs);
                });

                if (typeof exp.default === 'function') {
                    exp.default = makeTypingBlocker(exp.default);
                } else if (typeof exp === 'function') {
                    fnArgs[4].exports = makeTypingBlocker(exp);
                } else if (typeof exp === 'object') {
                    for (const key of Object.keys(exp)) {
                        if (typeof exp[key] === 'function' && /typing|chatState/i.test(key)) {
                            exp[key] = makeTypingBlocker(exp[key]);
                        }
                    }
                }
            });
        }

        // Apply registered string replacements (used for Relay store capture & Stories)
        if (moduleStringReplacements[name]) {
            const replacements = moduleStringReplacements[name];
            replacements.sort((a, b) => a.options.order - b.options.order);
            const skipEntry = replacements.find(r => r.options.skipOthers);
            const modifiedSource = skipEntry
                ? skipEntry.replacement(sourceStr)
                : replacements.reduce((src, r) => r.replacement(src), sourceStr);
            args[2] = createFnFromString(modifiedSource);
        }

        // Apply registered export listeners
        if (moduleExportListeners[name]) {
            args[2] = new Proxy(args[2], {
                apply(target, thisArg, fnArgs) {
                    if (fnArgs[5] && fnArgs[5].dependencies) {
                        for (let i = 0; i < fnArgs[5].dependencies.length; i++) {
                            fnArgs.push(fnArgs[5].dependencies[i].exports);
                        }
                    }
                    const result = target.apply(thisArg, fnArgs);
                    moduleExportListeners[name].forEach(cb => cb(fnArgs));
                    return result;
                }
            });
        }

        return args;
    }

    // ── Install the __d Proxy ─────────────────────────────────────────────────
    let currentD = window.__d;

    if (window.__d) {
        if (~currentD.toString().indexOf('__d_stub')) {
            delete window.__d;
        } else {
            currentD = new Proxy(window.__d, {
                apply: (target, thisArg, args) => {
                    args = processModuleArgs(args);
                    return target.apply(thisArg, args);
                }
            });
        }
    }

    Object.defineProperty(window, '__d', {
        get: function () { return currentD; },
        set: function (value) {
            currentD = new Proxy(value, {
                apply: (target, thisArg, args) => {
                    args = processModuleArgs(args);
                    return target.apply(thisArg, args);
                }
            });
        }
    });

    // ══════════════════════════════════════════════════════════════════════════
    // RELAY STORE FINDER - For Ad Detection (Preserved for homepage.js)
    // ══════════════════════════════════════════════════════════════════════════

    registerStringReplacement(
        'relay-runtime/store/RelayPublishQueue',
        (src) => src.replace(
            /,(\w+)=new\((\w+)\("relay-runtime\/mutations\/RelayRecordSourceProxy"/,
            ',$1=window["__fb_toolkit_relay_proxy"]=new($2("relay-runtime/mutations/RelayRecordSourceProxy"'
        )
    );

    window.storeFinder = function (id, path, args) {
        const proxy = window.__fb_toolkit_relay_proxy;
        if (!proxy) return undefined;

        const record = typeof id === 'string' ? proxy.get(id) : id;
        if (record === undefined) return record;

        let parts = path.replace(/\[(\d+)\]/g, '.$1')
            .replace(/\((.*?)\.(.*?)\)/g, '($1_*_*_*_*_$2)')
            .split('.');

        parts = parts.map(p => p.replaceAll('_*_*_*_*_', '.'));

        let current = record;

        for (let i = 0; i < parts.length; i++) {
            const part = parts[i];

            if (part === '*') {
                return current;
            }

            if (part.startsWith('^^')) {
                const [fieldName, fieldArgs] = parseFieldWithArgs(part.substring(2));
                current = current.getLinkedRecords(fieldName, fieldArgs);
                if (current === undefined) return undefined;
            } else if (part.startsWith('^')) {
                const [fieldName, fieldArgs] = parseFieldWithArgs(part.substring(1));
                current = current.getLinkedRecord(fieldName, fieldArgs);
                if (current == null) return undefined;
            } else if (/^\d+$/.test(part)) {
                current = current[parseInt(part)];
                if (current == null) return undefined;
            } else {
                const [fieldName, fieldArgs] = parseFieldWithArgs(part);
                current = current.getValue(fieldName, fieldArgs);
                if (current == null) return undefined;
            }
        }

        return current;

        function parseFieldWithArgs(part) {
            const [name, argsKey] = part.split('{');
            if (!argsKey) return [name, {}];
            if (!args) throw new Error('args undefined');
            return [name, args[argsKey.substring(0, argsKey.length - 1)] || {}];
        }
    };

    // ══════════════════════════════════════════════════════════════════════════
    // MODULE PROXY SYSTEM - For Component Interception (Preserved for homepage.js)
    // ══════════════════════════════════════════════════════════════════════════

    const moduleProxies = {};
    const moduleProxyListenerBound = {};

    function deepGet(obj, path, returnParent = false) {
        const parts = path.split(/\.|\[(\d+)\]/).filter(Boolean);
        let parent, current = obj;

        for (let i = 0; i < parts.length; i++) {
            parent = current;
            current = current[parts[i]];
            if (current === undefined) {
                return returnParent ? parent : undefined;
            }
        }
        return returnParent ? parent : current;
    }

    window.moduleProxyDefine = function (moduleName, options = {}) {
        const defaults = {
            order: 10,
            skipOthers: false,
            definerPath: '[6].default'
        };
        const opts = Object.assign({}, defaults, options);

        moduleProxies[moduleName] = moduleProxies[moduleName] || [];
        moduleProxies[moduleName].push({
            moduleName: moduleName,
            options: opts,
            component: undefined,
            fallback: undefined
        });

        if (!moduleProxyListenerBound[moduleName]) {
            moduleProxyListenerBound[moduleName] = true;
            registerExportListener(moduleName, (args) => {
                if (!moduleProxies[moduleName] || !moduleProxies[moduleName].length) return;

                const path = moduleProxies[moduleName][0].options.definerPath;
                const parent = deepGet(args, path, true);
                const propName = path.split('.').pop();
                const originalComponent = deepGet(args, path);

                if (!parent || !propName || typeof originalComponent !== 'function') {
                    return;
                }

                if (originalComponent.__fbToolkitProxyWrapped) {
                    return;
                }

                const wrappedComponent = function (...componentArgs) {
                    const originalResult = originalComponent.apply(originalComponent, componentArgs);
                    const proxies = moduleProxies[moduleName] || [];
                    const activeProxy = proxies.find((p) => typeof p.component === 'function');
                    if (!activeProxy) {
                        return originalResult;
                    }

                    const requireFn = args[3];
                    const react = requireFn && requireFn('react');
                    if (!react || typeof react.jsx !== 'function') {
                        return originalResult;
                    }

                    try {
                        return react.jsx(react.Fragment, {
                            children: react.jsx(activeProxy.component, {
                                payload: componentArgs[0],
                                SourceCmp: originalResult,
                                lastCmp: originalResult,
                                definedArgs: args,
                                callingArgs: componentArgs
                            })
                        });
                    } catch (err) {
                        console.error(`[fb-toolkit] Proxy render failed for ${moduleName}:`, err);
                        if (typeof activeProxy.fallback === 'function') {
                            try {
                                return activeProxy.fallback(err, {
                                    payload: componentArgs[0],
                                    lastCmp: originalResult
                                });
                            } catch (fallbackErr) {
                                console.error(`[fb-toolkit] Proxy fallback failed for ${moduleName}:`, fallbackErr);
                            }
                        }
                        return originalResult;
                    }
                };

                wrappedComponent.__fbToolkitProxyWrapped = true;
                parent[propName] = wrappedComponent;
            });
        }
    };

    window.defineModule = function (moduleName, component, options = {}) {
        if (!moduleProxies[moduleName]) {
            console.error(`[fb-toolkit] Undefined module proxy for ${moduleName}`);
            return;
        }

        const proxy = moduleProxies[moduleName][0];
        if (!proxy) {
            console.error(`[fb-toolkit] No proxy found for ${moduleName}`);
            return;
        }

        proxy.component = component;
        proxy.fallback = options.fallback;
    };

    window.moduleProxyDefine('CometFeedUnitErrorBoundary.react');
    window.moduleProxyDefine('CometAdsSideFeedUnitItem.react');
    window.moduleProxyDefine('CometHomeRightRailUnit.react', { definerPath: '[6].default.render' });

    // ══════════════════════════════════════════════════════════════════════════
    // EXPLICIT PRIVACY HOOKS (Export-Wrapped + Legacy Fallbacks)
    // ══════════════════════════════════════════════════════════════════════════

    // 1. WMI Messenger Send Public API (Wraps named read-receipt methods cleanly)
    registerExportListener('WmiMessengerSendPublicApi', (args) => {
        const exp = args[4]?.exports;
        if (!exp || typeof exp !== 'object') return;

        for (const key of Object.keys(exp)) {
            if (typeof exp[key] === 'function' && /markThreadRead/i.test(key)) {
                exp[key] = wrapFunction(exp[key], async function (...fnArgs) {
                    if (isPrivacyEnabled('DISABLE_READ')) {
                        return;
                    }
                    return exp[key].apply(this, fnArgs);
                });
            }
        }
    });

    // 2. Legacy LSPlatformMarkThreadRead variants
    ['3WebfSebfsiUlsbNdjutjnjuqPTM', 'mqnJ3WebfSebfsiUlsbNdjutjnjuqPTM', 'cfXmqnJ3WebfSebfsiUlsbNdjutjnjuqPTM'].forEach((mod) => {
        registerExportListener(mod, (args) => {
            wrapModuleExport(args, (original) => wrapFunction(original, function (...fnArgs) {
                if (isPrivacyEnabled('DISABLE_READ')) {
                    const deferred = fnArgs[fnArgs.length - 1];
                    if (deferred && typeof deferred.resolve === 'function') {
                        return deferred.resolve([]);
                    }
                    return Promise.resolve([]);
                }
                return original.apply(this, fnArgs);
            }));
        });
    });

    // 3. Typing Indicator Sender
    registerExportListener('spubdjeoJhojqzUeofTTM', (args) => {
        wrapModuleExport(args, (original) => wrapFunction(original, function (...fnArgs) {
            if (isPrivacyEnabled('DISABLE_TYPING')) {
                fnArgs[2] = false;
            }
            return original.apply(this, fnArgs);
        }));
    });

    // 4. Anonymous Story Viewing
    registerStringReplacement(
        'lppcfdbg.spg.offtov}udbfs/sfojbuopDufldvCftofqtvTtfjspuT',
        (src) => src.replace(
            /,onCardSeen:(\w+),/g,
            ',onCardSeen:window?.fb_toolkit?.unseen?.DISABLE_STORIES_SEEN?.enable ? ()=>{} : $1,'
        )
    );

    // ══════════════════════════════════════════════════════════════════════════
    // NETWORK-LEVEL FALLBACK SHIELD (fetch + WebSocket)
    // ══════════════════════════════════════════════════════════════════════════

    const origFetch = window.fetch;
    window.fetch = function (...args) {
        const [resource, config] = args;
        const url = typeof resource === 'string' ? resource : resource?.url || '';
        const body = typeof config?.body === 'string' ? config.body : '';
        const combined = url + body;

        if (isPrivacyEnabled('DISABLE_READ') && /markThreadRead|MarkThreadRead|mark_thread_read/i.test(combined)) {
            return Promise.resolve(new Response(JSON.stringify({ data: {} }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            }));
        }

        if (isPrivacyEnabled('DISABLE_TYPING') && /sendChatState|typing_indicator/i.test(combined)) {
            return Promise.resolve(new Response(JSON.stringify({ data: {} }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            }));
        }

        return origFetch.apply(this, args);
    };

    const origWSSend = WebSocket.prototype.send;
    const textDecoder = new TextDecoder();
    WebSocket.prototype.send = function (data) {
        try {
            let payload = '';
            if (typeof data === 'string') {
                payload = data;
            } else if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
                payload = textDecoder.decode(data);
            }

            if (payload) {
                if (isPrivacyEnabled('DISABLE_READ') && /markThreadRead|mark_thread_read/i.test(payload)) {
                    return;
                }
                if (isPrivacyEnabled('DISABLE_TYPING') && /sendChatStateFromComposer|typing_indicator/i.test(payload)) {
                    return;
                }
            }
        } catch (e) {
            // Fall through and send normally if inspection fails
        }
        return origWSSend.apply(this, arguments);
    };

})();
