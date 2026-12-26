let serial = 0;
/** Loads a cross-origin JSONP response. Only call this with trusted, fixed hosts. */
export function jsonp(url: string, timeout = 5500): Promise<any> {
  return new Promise((resolve, reject) => {
    const name = "offshuffle_jsonp_" + ++serial;
    const script = document.createElement("script");
    const scope = window as any;
    const timer = setTimeout(() => fail(), timeout);
    function clean() {
      clearTimeout(timer);
      script.remove();
    }
    function fail() {
      clean();
      // A slow response may still arrive and must find a callback to call.
      scope[name] = () => delete scope[name];
      reject(new Error("Service unavailable"));
    }
    scope[name] = (data: unknown) => {
      clean();
      delete scope[name];
      resolve(data);
    };
    script.onerror = fail;
    script.src = url + "&callback=" + name;
    document.head.append(script);
  });
}
