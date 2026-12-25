from server_lib import HTTPServer, SafeDict, HTTPResponse, read_file, write_file, log
import os
import subprocess
import typing
import threading

if os.path.exists("ffmpeg_server_files"):
	[os.remove("ffmpeg_server_files/"+p) for p in os.listdir("ffmpeg_server_files")]
else:
	os.makedirs("ffmpeg_server_files")

FFMPEG_ARGS = [
	"bwrap",
	"--ro-bind", "/usr", "/usr",
	"--ro-bind", "/lib", "/lib",
	"--ro-bind", "/lib64", "/lib64",
	"--ro-bind", "/bin", "/bin",
	"--ro-bind", "/etc/alternatives", "/etc/alternatives",
	"--dev", "/dev",
	"--proc", "/proc",
	"--bind", "./ffmpeg_server_files", "/ffmpeg",
	"--chdir", "/ffmpeg",
	"--unshare-all",
	"--die-with-parent",
	"ffmpeg", "-nostdin", "-y"
]
FFPROBE_ARGS = [
	"bwrap",
	"--ro-bind", "/usr", "/usr",
	"--ro-bind", "/lib", "/lib",
	"--ro-bind", "/lib64", "/lib64",
	"--ro-bind", "/bin", "/bin",
	"--ro-bind", "/etc/alternatives", "/etc/alternatives",
	"--dev", "/dev",
	"--proc", "/proc",
	"--bind", "ffmpeg_server_files", "/ffmpeg",
	"--chdir", "/ffmpeg",
	"--unshare-all",
	"--die-with-parent",
	"ffprobe"
]

def fixPath(path: str):
	segments = path.split("/")
	parsed: list[str] = []
	for i in range(len(segments)):
		if segments[i] == "": continue
		if segments[i].startswith("."): continue
		parsed.append(segments[i])
	return "/".join(parsed)

class FFmpegActionState(typing.TypedDict):
	logs: bytes
	finished: None | int
currentAction: FFmpegActionState = { "logs": b"", "finished": None }

def getLogsFromCommand(proc: subprocess.Popen[bytes]):
	if proc.stderr != None:
		for line in proc.stderr:
			currentAction["logs"] += line
	currentAction["finished"] = proc.wait()

class FFmpegServer(HTTPServer):
	def get(self, path: str, query: SafeDict, headers: SafeDict, cookies: SafeDict) -> HTTPResponse:
		if path == "/":
			action = query.get("action")
			if action == "get_file":
				path = "ffmpeg_server_files/" + fixPath(query.get("path"))
				if not os.path.isfile(path):
					return {
						"status": 400,
						"headers": {
							"Access-Control-Allow-Origin": "*"
						},
						"content": b"File Not Found"
					}
				print("[ffmpeg server] Reading file", path)
				return {
					"status": 200,
					"headers": {
						"Access-Control-Allow-Origin": "*"
					},
					"content": read_file(path)
				}
			elif action == "get_new_logs":
				logs = currentAction["logs"]
				currentAction["logs"] = b""
				return {
					"status": 200,
					"headers": {
						"Access-Control-Allow-Origin": "*"
					},
					"content": logs + (b"" if currentAction["finished"] == None else str(currentAction["finished"]).encode("UTF-8"))
				}
			return {
				"status": 400,
				"headers": {
					"Access-Control-Allow-Origin": "*"
				},
				"content": b"Unknown Action"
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
	def post(self, path: str, query: SafeDict, body: bytes) -> HTTPResponse:
		if path == "/":
			action = query.get("action")
			if action == "write_file":
				path = "ffmpeg_server_files/" + fixPath(query.get("path"))
				print("[ffmpeg server] Creating file", path, f"(size: {len(body)})")
				write_file(path, body)
			elif action == "delete_file":
				path = "ffmpeg_server_files/" + fixPath(query.get("path"))
				print("[ffmpeg server] Deleting file", path)
				os.remove(path)
				pass
			elif action == "ffprobe":
				args = body.decode("UTF-8").split("\n")
				if args[-2] == "-o":
					outputFile = "ffmpeg_server_files/" + fixPath(args[-1])
					args = args[:-2]
					print("[ffmpeg server] Running ffprobe", *args, f"[output file: {outputFile}]")
					proc = subprocess.run([*FFPROBE_ARGS, *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
					write_file(outputFile, proc.stdout)
				else:
					return {
						"status": 400,
						"headers": {
							"Access-Control-Allow-Origin": "*"
						},
						"content": b"Please end the argument list with \"-o file.txt\" to indicate output file"
					}
			elif action == "ffmpeg":
				args = body.decode("UTF-8").split("\n")
				print("[ffmpeg server] Running ffmpeg", *args)
				currentAction["logs"] = b""
				currentAction["finished"] = None
				proc = subprocess.Popen([*FFMPEG_ARGS, *args], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
				threading.Thread(target=getLogsFromCommand, args=(proc, )).start()
			else:
				return {
					"status": 400,
					"headers": {
						"Access-Control-Allow-Origin": "*"
					},
					"content": b"Unknown Action"
				}
			return {
				"status": 200,
				"headers": {
					"Access-Control-Allow-Origin": "*"
				},
				"content": b""
			}
		else: # 404 page
			log("", "404 encountered: " + path)
			return {
				"status": 404,
				"headers": {},
				"content": b""
			}

server = FFmpegServer('0.0.0.0', 10416)
server.run()
