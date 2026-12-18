module.exports = {
  requires: {
    bundle: "ai"
  },
  run: [{
    method: "shell.run",
    params: {
      path: "app",
      message: "\"{{which('node')}}\" engine.mjs"
    }
  }, {
    // DeFormer (12-instrument stems) runs only on an NVIDIA card: download it there, from the start.
    when: "{{gpu === 'nvidia'}}",
    method: "shell.run",
    params: {
      path: "app",
      message: "\"{{which('node')}}\" stems.mjs --download deformer"
    }
  }]
};
