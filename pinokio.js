module.exports = {
  version: "7.0",
  title: "Lucere Frequenza Studio",
  description: "Local music studio for ACE Music V1 Flash, with LoRA loading",
  icon: "app/public/mark.png",
  menu: async (kernel, info) => {
    const jobs = [
      { script: "install.js", title: "Installing" },
      { script: "update.js", title: "Updating" },
      { script: "reset.js", title: "Resetting" }
    ];
    const active = jobs.find(job => info.running(job.script));
    if (active) {
      return [{ default: true, icon: "fa-solid fa-terminal", text: active.title, href: active.script }];
    }

    if (info.running("start.js")) {
      const url = info.local("start.js")?.url;
      const terminal = { default: !url, icon: "fa-solid fa-terminal", text: "Terminal", href: "start.js" };
      return url
        ? [{ default: true, icon: "fa-solid fa-music", text: "Open the studio", href: url }, terminal]
        : [terminal];
    }

    const installed = info.exists("app/.engine/acemusic.exe");
    const menu = [
      { default: installed, icon: "fa-solid fa-play", text: "Start", href: "start.js" },
      { default: !installed, icon: "fa-solid fa-download", text: "Install", href: "install.js" }
    ];
    if (installed) {
      menu.push(
        { icon: "fa-solid fa-rotate", text: "Update", href: "update.js" },
        { icon: "fa-regular fa-circle-xmark", text: "Reset", href: "reset.js",
          confirm: "Remove the local installation of the engine? The model weights and your songs are kept." }
      );
    }
    return menu;
  }
};
