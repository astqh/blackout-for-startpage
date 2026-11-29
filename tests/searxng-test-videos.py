"""Offline SearXNG video engine for the tests: video results with thumbnails and lengths, including the same YouTube
video three times (youtube.com, youtu.be, a Piped mirror) to test duplicates. Pictures come from the stand-in server
(tests/fakeai.js). Copy to searx/engines/blackout_test_videos.py."""
engine_type = "offline"
categories = ["videos"]
IMG = "http://127.0.0.1:9999/img/"

def search(query, params):
    q = query.strip()
    rows = [
        ("https://www.youtube.com/watch?v=abc123XYZ00", "%s explained in 10 minutes" % q, "10:02", 480, 360),
        ("https://vimeo.com/12345", "%s, a short film" % q, "3:41", 640, 360),
        ("https://youtu.be/abc123XYZ00", "%s explained in 10 minutes" % q, "10:02", 320, 180),
        ("https://www.youtube.com/watch?v=def456UVW11", "The history of %s" % q, "1:02:15", 480, 360),
        ("https://piped.video/watch?v=abc123XYZ00", "%s explained in 10 minutes" % q, "10:02", 320, 180),
        ("https://www.dailymotion.com/video/x8abc", "%s for beginners" % q, "7:30", 480, 270),
    ]
    return [{"template": "videos.html", "url": u, "title": t, "content": "A video about %s." % q, "length": l,
             "thumbnail": IMG + "%dx%d.svg?i=%d" % (w, h, i)} for i, (u, t, l, w, h) in enumerate(rows, 1)]
