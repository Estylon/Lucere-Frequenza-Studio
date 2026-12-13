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
  }]
};
