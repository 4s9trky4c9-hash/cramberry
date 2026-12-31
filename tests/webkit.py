# Drives WebKitGTK (the engine family Safari uses) for tests/browsers.js.
# One process is one device, with real storage on disk in the folder given.
# Needs: apt-get install gir1.2-webkit2-4.1 python3-gi xvfb xdotool
# Reads one JSON command per line and answers with one JSON line each.
import sys, json, threading
import gi
gi.require_version('Gtk', '3.0'); gi.require_version('Gdk', '3.0'); gi.require_version('WebKit2', '4.1')
from gi.repository import Gdk, Gtk, GLib, WebKit2 as W

folder, init, width, height = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
context = W.WebContext.new_with_website_data_manager(W.WebsiteDataManager(base_data_directory=folder + '/data', base_cache_directory=folder + '/cache'))
tabs, waiting = {}, {}

def say(n, **out):
    sys.stdout.write(json.dumps({'n': n, **out}) + '\n'); sys.stdout.flush()

def tab(name):
    if name not in tabs:
        content = W.UserContentManager()
        if init:
            content.add_script(W.UserScript.new(init, W.UserContentInjectedFrames.ALL_FRAMES, W.UserScriptInjectionTime.START, None, None))
        view = W.WebView(web_context=context, user_content_manager=content)
        window = Gtk.Window(); window.set_default_size(width, height); window.add(view); window.show_all()
        def loaded(v, event):
            if event == W.LoadEvent.FINISHED and name in waiting: say(waiting.pop(name), ok=None)
        def failed(v, event, uri, error):
            if name in waiting: say(waiting.pop(name), error=error.message)
            return True
        view.connect('load-changed', loaded); view.connect('load-failed', failed)
        view.connect('web-process-terminated', lambda v, why: (say(waiting.pop(name, -1), error='WebKit crashed')))
        tabs[name] = view
    return tabs[name]

def handle(line):
    c = json.loads(line); n, view = c['n'], tab(c['tab'])
    if c['do'] == 'goto':
        waiting[c['tab']] = n; view.load_uri(c['url'])
    elif c['do'] == 'run':
        def done(v, result):
            try: say(n, ok=v.call_async_javascript_function_finish(result).to_string())
            except GLib.Error as e: say(n, error=e.message)
        view.call_async_javascript_function(c['js'], -1, None, None, None, None, done)
    elif c['do'] == 'shot':
        # WebKit's own snapshot call never answers without a graphics card, so copy the window from the screen.
        win = view.get_window()
        Gdk.pixbuf_get_from_window(win, 0, 0, win.get_width(), win.get_height()).savev(c['path'], 'png', [], [])
        say(n, ok=None)
    return False

def read():
    for line in sys.stdin: GLib.idle_add(handle, line)
    GLib.idle_add(Gtk.main_quit)
threading.Thread(target=read, daemon=True).start()
Gtk.main()
