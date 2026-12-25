import * as React from 'react';
export const WebView = ({ source, onLoadEnd }) => React.createElement('iframe', { src: source.uri, title: 'Card issuer', onLoad: onLoadEnd, sandbox: 'allow-scripts allow-same-origin', style: { flex: 1, border: 0, width: '100%', height: '100%' } });
export default WebView;
