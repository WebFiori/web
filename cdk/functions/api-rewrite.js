// CloudFront Function, viewer request (runtime cloudfront-js-2.0).
//
// The API reference is prerendered to <path>/index.html (ADR-0068). S3 does not
// serve a folder index for /api/latest/WebFiori/Http, so such a request is rewritten
// to the file. A path that has no file still ends in the distribution's 403/404
// response, which serves the app, and the app shows its "not found" page.
function handler(event) {
  var request = event.request;
  var uri = request.uri;

  // /api has no page of its own. A permanent redirect keeps one address for the index.
  if (uri === '/api' || uri === '/api/') {
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: { location: { value: '/api/latest' } }
    };
  }

  if (uri.indexOf('/api/') === 0) {
    var last = uri.substring(uri.lastIndexOf('/') + 1);
    if (uri.charAt(uri.length - 1) === '/') {
      request.uri = uri + 'index.html';
    } else if (last.indexOf('.') === -1) {
      request.uri = uri + '/index.html';
    }
  }
  return request;
}
