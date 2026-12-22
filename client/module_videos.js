class VideoMediaType extends MediaType {
	/**
	 * @param {number} width
	 * @param {number} height
	 * @param {number} framerate
	 * @param {number} duration
	 */
	constructor(width, height, framerate, duration) {
		super();
		this.width = width;
		this.height = height;
		this.framerate = framerate;
		this.duration = duration;
	}
	/** @param {Blob} blob */
	async loadToVideoElement(blob, adjustSize = false) {
		let url = URL.createObjectURL(blob);
		let video = document.createElement("video");
		video.src = url;
		await new Promise((resolve, reject) => {
			video.addEventListener("error", reject, { once: true });
			video.addEventListener("canplaythrough", resolve, { once: true });
		});
		// adjust size of this type?
		if (adjustSize) {
			this.width = video.videoWidth;
			this.height = video.videoHeight;
		}
		// finish
		return video;
	}
	getFileExtension() { return "mp4"; }
	/**
	 * @param {Blob} value
	 * @param {HTMLCanvasElement} canvas
	 */
	async drawPreviewImage(value, canvas) {
		canvas.width = this.width;
		canvas.height = this.height;
		let video = await this.loadToVideoElement(value);
		// seek video
		await new Promise((resolve) => {
			video.addEventListener("seeked", resolve, { once: true });
			video.currentTime = 0;
		});
		let ctx = canvas.getContext('2d');
		if (ctx == null) throw new Error("missing context");
		ctx.drawImage(video, 0, 0);
	}
	/**
	 * @param {Blob} value
	 * @param {HTMLElement} element
	 */
	async displayInDialog(value, element) {
		let scale = Math.min(1, window.innerWidth*0.875/this.width, window.innerHeight*0.75/this.height);
		let videoElement = element.appendChild(await this.loadToVideoElement(value));
		videoElement.setAttribute("style", `width: ${this.width*scale}px; height: ${this.height*scale}px; box-shadow: 0 0.125em 0.75em white;`);
		videoElement.setAttribute("controls", "");
	}
	getAppearance() {
		return {
			color: "#F30",
			whiteText: false,
			text: `${this.width}x${this.height}@${this.framerate} ${Utils.formatDuration(this.duration)}`
		};
	}
	/** @param {MediaType} other */
	equals(other) {
		if (other instanceof VideoMediaType) {
			if (this.width != other.width) return false;
			if (this.height != other.height) return false;
			if (this.framerate != other.framerate) return false;
			if (this.duration != other.duration) return false;
			return true;
		} else return false;
	}
	toJSON() {
		return {
			width: this.width,
			height: this.height,
			framerate: this.framerate,
			duration: this.duration
		}
	}
	/** @param {JSONValue} data */
	static fromJSON(data) {
		let v = Utils.obj(data, ["width", "height", "framerate", "duration"]);
		return new VideoMediaType(
			clamp(v.width, 1),
			clamp(v.height, 1),
			clamp(v.framerate, 1),
			Math.max(Number(v.duration), 0)
		);
	}
}

(() => {
	app.media_type_ids.set("video", VideoMediaType);
	app.upload_handlers.push((file, probeResult) => {
		// check file type
		if (probeResult == null) return null;
		let duration = probeResult.duration;
		let streams = probeResult.streams;
		// check streams
		if (streams.some((v) => v.type == "audio")) return null; // this is audio or av
		let videoStream = streams.flatMap((v) => v.type == "video" ? [v] : []).at(0);
		if (videoStream == null) return null;
		// extract stream & re-encode the video
		let type = new VideoMediaType(videoStream.width, videoStream.height, videoStream.framerate, duration);
		let p = new Progress();
		FFmpegAccessor.do_extractOneStream(file, videoStream, (time) => p.setProgress(time/duration)).then((resultBlob) => {
			p.setResult(new MediaValue(type, resultBlob));
		});
		p.debug();
		return p;
	});
	/** @param {{ width: number, height: number, frames: number, inputFramerate: number, outputFramerate: number }} config */
	function setupVideoFromImages(config, addFrames = 0) {
		let duration = (config.frames+addFrames) / config.inputFramerate;
		let type = new VideoMediaType(config.width, config.height, config.outputFramerate, duration);
		return { inType: new ImageMediaType("RGB", config.width, config.height), outType: type };
	}
	/** @type {MediaOperatorDefinition<{ width: number, height: number, frames: number, inputFramerate: number, outputFramerate: number }, { inType: ImageMediaType, outType: VideoMediaType }>} */
	let mo_video_from_images = {
		slowSetup: async (config) => setupVideoFromImages(config),
		getInputs: (config) => [...Array(config.frames).keys()].map((v) => config.inType),
		getOutputs: (config) => [
			/** @type {MediaOperatorDefinedOutput<VideoMediaType>} */({
				type: config.outType,
				exec: (inputs) => {
					// get images
					let images = inputs.map((v) => v.value);
					// make video
					let p = new Progress();
					FFmpegAccessor.do_videoFromImages(images, config.inputFramerate, config.outputFramerate, (time) => p.setProgress(time/config.outType.duration)).then((resultBlob) => {
						p.setResult(new MediaValue(config.outType, resultBlob));
					});
					return p;
				}
			})
		],
		tryAdapt: (config, setupResult, input, newType) => newType.equals(setupResult.inType) ? {
			config: Object.assign({}, config, { frames: config.frames+1 }),
			setupResult: setupVideoFromImages(config, 1)
		} : { config, setupResult },
		configEquals: (a, b) => a.width == b.width && a.height == b.height && a.frames == b.frames && a.inputFramerate == b.inputFramerate && a.outputFramerate == b.outputFramerate,
		makePreviewElement: (config) => {
			let e = document.createElement("div");
			e.innerHTML = `<h4>Video From Images</h4><p>${config.inputFramerate} image(s) per second</p>`;
			return e;
		},
		dialog: OpEditDialog.createProvider((element, currentConfig) => {
			// Build content
			let f = element.appendChild(document.createElement("div"));
				f.appendChild(document.createTextNode("Number of Frames: "));
				let frameCountInput = f.appendChild(document.createElement("input"));
					frameCountInput.setAttribute("type", "number");
					frameCountInput.setAttribute("min", "1");
					frameCountInput.setAttribute("step", "1");
					frameCountInput.valueAsNumber = currentConfig.frames;
			element.appendChild(document.createElement("h4")).innerText = "Video Size:";
			let w = element.appendChild(document.createElement("div"));
				w.appendChild(document.createTextNode("Width: "));
				let widthInput = w.appendChild(document.createElement("input"));
					widthInput.setAttribute("type", "number");
					widthInput.setAttribute("min", "1");
					widthInput.setAttribute("step", "1");
					widthInput.valueAsNumber = currentConfig.width;
			let h = element.appendChild(document.createElement("div"));
				h.appendChild(document.createTextNode("Height: "));
				let heightInput = h.appendChild(document.createElement("input"));
					heightInput.setAttribute("type", "number");
					heightInput.setAttribute("min", "1");
					heightInput.setAttribute("step", "1");
					heightInput.valueAsNumber = currentConfig.height;
			element.appendChild(document.createElement("h4")).innerText = "Framerate:";
			let ifr = element.appendChild(document.createElement("div"));
				ifr.appendChild(document.createTextNode("Input: "));
				let inputFramerateInput = ifr.appendChild(document.createElement("input"));
					inputFramerateInput.setAttribute("type", "number");
					inputFramerateInput.setAttribute("min", "1");
					inputFramerateInput.setAttribute("step", "1");
					inputFramerateInput.valueAsNumber = currentConfig.inputFramerate;
					inputFramerateInput.addEventListener("input", () => outputFramerateInput.setAttribute("step", currentConfig.inputFramerate.toString()));
			let ofr = element.appendChild(document.createElement("div"));
				ofr.appendChild(document.createTextNode("Output: "));
				let outputFramerateInput = ofr.appendChild(document.createElement("input"));
					outputFramerateInput.setAttribute("type", "number");
					outputFramerateInput.setAttribute("min", "1");
					outputFramerateInput.setAttribute("step", currentConfig.inputFramerate.toString());
					outputFramerateInput.valueAsNumber = currentConfig.outputFramerate;
			// New config provider
			return () => ({
				width: clamp(widthInput.valueAsNumber, 1),
				height: clamp(heightInput.valueAsNumber, 1),
				frames: clamp(frameCountInput.valueAsNumber, 1),
				inputFramerate: Math.max(inputFramerateInput.valueAsNumber, 0),
				outputFramerate: clamp(outputFramerateInput.valueAsNumber, 0)
			});
		})
	}
	app.addPaletteItem({
		config: { width: 1920, height: 1080, frames: 1, inputFramerate: 1, outputFramerate: 60 },
		rawSetupResult: { inType: new ImageMediaType("RGB", 1920, 1080), outType: new VideoMediaType(1920, 1080, 60, 1) },
		operator: mo_video_from_images
	});
	app.registerSerializer(
		"video_from_images", mo_video_from_images,
		(c) => c,
		Utils.bindObj(["width", "height", "frames", "inputFramerate", "outputFramerate"], (d) => ({
			width: clamp(d.width, 1),
			height: clamp(d.height, 1),
			frames: clamp(d.frames, 1),
			inputFramerate: Math.max(Number(d.inputFramerate), 0),
			outputFramerate: clamp(d.outputFramerate, 0)
		}))
	);
	/** @type {MediaOperatorDefinition<{ inType: VideoMediaType, width: number, height: number }, {}>} */
	let mo_video_resize = {
		slowSetup: async (config) => ({}),
		getInputs: (config) => [config.inType],
		getOutputs: (config) => [
			/** @type {MediaOperatorDefinedOutput<VideoMediaType>} */({
				type: new VideoMediaType(config.width, config.height, config.inType.framerate, config.inType.duration),
				exec: (inputs) => {
					let inputBlob = inputs[0].cast(config.inType).value;
					// make video
					let p = new Progress();
					FFmpegAccessor.do_resizeVideo(inputBlob, config.width, config.height, (time) => p.setProgress(time/config.inType.duration)).then((resultBlob) => {
						let outType = new VideoMediaType(config.width, config.height, config.inType.framerate, config.inType.duration);
						p.setResult(new MediaValue(outType, resultBlob));
					});
					return p;
				}
			})
		],
		tryAdapt: (config, setupResult, input, newType) => newType instanceof VideoMediaType ? { config: { inType: newType, width: config.width, height: config.height }, setupResult } : { config, setupResult },
		configEquals: (a, b) => a.inType.equals(b.inType) && a.width == b.width && a.height == b.height,
		makePreviewElement: (config) => {
			let e = document.createElement("div");
			e.innerHTML = `<h4>Resize</h4><p>to ${config.width}x${config.height}</p>`;
			return e;
		},
		dialog: OpEditDialog.createProvider((element, currentConfig) => {
			// Build content
			element.appendChild(document.createElement("h4")).innerText = "New Size:";
			let w = element.appendChild(document.createElement("div"));
				w.appendChild(document.createTextNode("Width: "));
				let widthInput = w.appendChild(document.createElement("input"));
					widthInput.setAttribute("type", "number");
					widthInput.setAttribute("min", "1");
					widthInput.setAttribute("step", "1");
					widthInput.valueAsNumber = currentConfig.width;
			let h = element.appendChild(document.createElement("div"));
				h.appendChild(document.createTextNode("Height: "));
				let heightInput = h.appendChild(document.createElement("input"));
					heightInput.setAttribute("type", "number");
					heightInput.setAttribute("min", "1");
					heightInput.setAttribute("step", "1");
					heightInput.valueAsNumber = currentConfig.height;
			// New config provider
			return () => ({
				inType: currentConfig.inType,
				width: clamp(widthInput.valueAsNumber, 1),
				height: clamp(heightInput.valueAsNumber, 1)
			});
		})
	}
	app.addPaletteItem({
		config: { inType: new VideoMediaType(500, 500, 60, 10), width: 1920, height: 1080 },
		rawSetupResult: {},
		operator: mo_video_resize
	});
	app.registerSerializer(
		"video_resize", mo_video_resize,
		(c) => ({ inType: c.inType.toJSON(), width: c.width, height: c.height }),
		Utils.bindObj(["inType", "width", "height"], (d) => ({
			inType: VideoMediaType.fromJSON(d.inType),
			width: clamp(d.width, 1),
			height: clamp(d.height, 1)
		}))
	);
})();
