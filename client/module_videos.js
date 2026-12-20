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
			clamp(v.duration, 0)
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
		FFmpegAccessor.extractOneStream(file, videoStream, (time) => p.setProgress(time/duration)).then((resultBlob) => {
			p.setResult(new MediaValue(type, resultBlob));
		});
		p.debug();
		return p;
	});
})();
