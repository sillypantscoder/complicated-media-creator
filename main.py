from server_lib import HTTPServer, SafeDict, HTTPResponse, read_file, log

class MediaCreatorServer(HTTPServer):
	def get(self, path: str, query: SafeDict, headers: SafeDict, cookies: SafeDict) -> HTTPResponse:
		if path == "/":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/html"
				},
				"content": read_file("client/index.html")
			}
		elif path == "/utils.js":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/javascript"
				},
				"content": read_file("client/utils.js")
			}
		elif path == "/media_defs.js":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/javascript"
				},
				"content": read_file("client/media_defs.js")
			}
		elif path == "/main.js":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/javascript"
				},
				"content": read_file("client/main.js")
			}
		elif path == "/module_images.js":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/javascript"
				},
				"content": read_file("client/module_images.js")
			}
		elif path == "/module_videos.js":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/javascript"
				},
				"content": read_file("client/module_videos.js")
			}
		elif path == "/jszip.min.js":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/javascript"
				},
				"content": read_file("jszip/jszip.min.js")
			}
		elif path == "/ffmpeg/ffmpeg.js":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/javascript"
				},
				"content": read_file("ffmpeg/ffmpeg.js")
			}
		elif path == "/ffmpeg/core.js":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/javascript"
				},
				"content": read_file("ffmpeg/core.js")
			}
		elif path == "/ffmpeg/worker.js":
			return {
				"status": 200,
				"headers": {
					"Content-Type": "text/javascript"
				},
				"content": read_file("ffmpeg/worker.js")
			}
		else: # 404 page
			log("", "404 encountered: " + path)
			return {
				"status": 404,
				"headers": {
					"Content-Type": "text/html"
				},
				"content": b"404 Page Not Found"
			}
	# def post(self, path: str, query: SafeDict, body: bytes) -> HTTPResponse:
	# 	log("#", "404 POST encountered: " + path)
	# 	return {
	# 		"status": 404,
	# 		"headers": {
	# 			"Content-Type": "text/html"
	# 		},
	# 		"content": b"404 POST"
	# 	}

server = MediaCreatorServer('0.0.0.0', 10415)
server.run()
