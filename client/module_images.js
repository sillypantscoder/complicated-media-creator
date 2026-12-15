class ImageMediaType extends MediaType {
	/**
	 * @param {"RGB" | "RGBA" | "L"} mode
	 * @param {number} width
	 * @param {number} height
	 */
	constructor(mode, width, height) {
		super();
		this.mode = mode;
		this.width = width;
		this.height = height;
	}
	/** @param {Blob} blob */
	async parse(blob, adjustSize = false) {
		let url = URL.createObjectURL(blob);
		let image = new Image();
		image.src = url;
		await new Promise((resolve, reject) => {
			image.addEventListener("error", reject, { once: true });
			image.addEventListener("load", resolve, { once: true });
		});
		URL.revokeObjectURL(url);
		// adjust size of this type
		if (adjustSize) {
			this.width = image.naturalWidth;
			this.height = image.naturalHeight;
		}
		// draw to canvas
		let canvas = new OffscreenCanvas(this.width, this.height);
		let ctx = canvas.getContext('2d');
		if (ctx != null) ctx.drawImage(image, 0, 0);
		return canvas;
	}
	getFileExtension() { return "png"; }
	/**
	 * @param {Blob} value
	 * @param {HTMLCanvasElement} canvas
	 */
	async drawPreviewImage(value, canvas) {
		canvas.width = this.width;
		canvas.height = this.height;
		let img = await this.parse(value);
		let ctx = canvas.getContext('2d');
		if (ctx == null) throw new Error("missing context");
		ctx.drawImage(img, 0, 0);
	}
	/**
	 * @param {Blob} value
	 * @param {HTMLElement} element
	 */
	async displayInDialog(value, element) {
		let img = await this.parse(value);
		let scale = Math.min(1, window.innerWidth*0.875/this.width, window.innerHeight*0.75/this.height);
		let canvas = element.appendChild(document.createElement("canvas"));
		canvas.setAttribute("style", `width: ${this.width*scale}px; height: ${this.height*scale}px; box-shadow: 0 0.125em 0.75em white;`);
		canvas.width = this.width;
		canvas.height = this.height;
		let ctx = canvas.getContext('2d') ?? die("missing ctx");
		ctx.drawImage(img, 0, 0);
	}
	getAppearance() {
		return {
			color: "#FF0",
			whiteText: false,
			text: `${this.mode} ${this.width}x${this.height}`
		};
	}
	/** @param {MediaType} other */
	equals(other) {
		if (other instanceof ImageMediaType) {
			if (this.mode != other.mode) return false;
			if (this.width != other.width) return false;
			if (this.height != other.height) return false;
			return true;
		} else return false;
	}
	toJSON() {
		return {
			mode: this.mode,
			width: this.width,
			height: this.height
		}
	}
	/** @param {JSONValue} data */
	static fromJSON(data) {
		let v = Utils.obj(data, ["mode", "width", "height"]);
		return new ImageMediaType(
			v.mode == "RGB" ? "RGB" : (v.mode == "L" ? "L" : "RGBA"),
			clamp(v.width, 1),
			clamp(v.height, 1)
		);
	}
}

(() => {
	app.media_type_ids.set("image", ImageMediaType);
	app.upload_handlers.push((f) => {
		let p = new Progress();
		(async () => {
			// check file type
			if (! ["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(f.type)) throw new Error("Not an image file");
			// load image
			let type = new ImageMediaType("RGBA", 1, 1);
			let fixedBlob = await (await type.parse(f, true)).convertToBlob({ type: "image/png" });
			return new MediaValue(type, fixedBlob);
		})().then((v) => p.setResult(v));
		return p;
	});
	/** @type {MediaOperatorDefinition<{ r: number, g: number, b: number, a: number | null, width: number, height: number }, { outType: ImageMediaType }>} */
	let mo_blank_image = {
		slowSetup: async (config) => {
			let type = new ImageMediaType(config.a == null ? "RGB" : "RGBA", config.width, config.height);
			return { outType: type };
		},
		getInputs: (config) => [],
		getOutputs: (config) => [
			/** @type {MediaOperatorDefinedOutput<ImageMediaType>} */({
				type: config.outType,
				exec: (inputs) => {
					let p = new Progress();
					(async () => {
						// generate image
						let newCanvas = new OffscreenCanvas(config.width, config.height);
						let ctx = newCanvas.getContext('2d');
						if (ctx == null) return Progress.instacrash("missing ctx", newCanvas);
						ctx.fillStyle = `rgb(${config.r} ${config.g} ${config.b} / ${100 * (config.a ?? 255) / 255}%)`;
						ctx.fillRect(0, 0, config.width, config.height);
						// finish
						let blob = await newCanvas.convertToBlob({ type: "image/png" });
						return new MediaValue(config.outType, blob);
					})().then((v) => p.setResult(v));
					return p;
				}
			})
		],
		tryAdapt: (config, setupResult, input, newType) => ({ config, setupResult }),
		configEquals: (a, b) => a.r == b.r && a.g == b.g && a.b == b.b && a.a == b.a && a.width == b.width && a.height == b.height,
		makePreviewElement: (config) => {
			let e = document.createElement("div");
			e.innerHTML = `<h4>Blank Image</h4><p>Color: ${Utils.colorRGBToHex(config)}</p>${config.a == null ? `` : `<p>Opacity: ${config.a} (${Math.round(100*config.a/255)}%)</p>`}<p>Size: ${config.width}x${config.height}</p>`;
			return e;
		},
		dialog: OpEditDialog.createProvider((element, currentConfig) => {
			// Build content
			element.appendChild(document.createElement("h4")).innerText = "Image Color:";
			let colorInput = element.appendChild(document.createElement("input"));
				colorInput.setAttribute("type", "color");
				colorInput.value = Utils.colorRGBToHex(currentConfig);
			let t = element.appendChild(document.createElement("div"));
				let transparencyCheckbox = t.appendChild(document.createElement("input"));
					transparencyCheckbox.setAttribute("type", "checkbox");
					transparencyCheckbox.checked = currentConfig.a != null;
					// when checked or unchecked:
					transparencyCheckbox.addEventListener("input", () => {
						if (transparencyCheckbox.checked) {
							transparencyValue.disabled = false;
						} else {
							transparencyValue.disabled = true;
						}
					});
				t.appendChild(document.createTextNode(" Transparency: "));
				let transparencyValue = t.appendChild(document.createElement("input"));
					transparencyValue.setAttribute("type", "number");
					transparencyValue.setAttribute("min", "0");
					transparencyValue.setAttribute("max", "255");
					transparencyValue.setAttribute("step", "1");
					transparencyValue.valueAsNumber = currentConfig.a ?? 255;
					if (currentConfig.a == null) transparencyValue.disabled = true;
			element.appendChild(document.createElement("h4")).innerText = "Output Size:";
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
				...Utils.colorHexToRGB(colorInput.value),
				a: transparencyCheckbox.checked ? clamp(transparencyValue.valueAsNumber, 0, 255) : null,
				width: clamp(widthInput.valueAsNumber, 1),
				height: clamp(heightInput.valueAsNumber, 1)
			});
		})
	}
	app.addPaletteItem({
		config: { r: 0, g: 0, b: 0, a: null, width: 1920, height: 1080 },
		rawSetupResult: { outType: new ImageMediaType("RGB", 1920, 1080) },
		operator: mo_blank_image
	});
	app.registerSerializer(
		"blank_image", mo_blank_image,
		(c) => c,
		Utils.bindObj(["r", "g", "b", "a", "width", "height"], (d) => ({
			r: clamp(d.r, 0, 255),
			g: clamp(d.g, 0, 255),
			b: clamp(d.b, 0, 255),
			a: typeof d.a == "number" ? clamp(d.a, 0, 255) : null,
			width: clamp(d.width, 1),
			height: clamp(d.height, 1)
		}))
	);
	/** @type {MediaOperatorDefinition<{ inType: ImageMediaType, width: number, height: number }, {}>} */
	let mo_resize = {
		slowSetup: async (config) => ({}),
		getInputs: (config) => [config.inType],
		getOutputs: (config) => [
			/** @type {MediaOperatorDefinedOutput<ImageMediaType>} */({
				type: new ImageMediaType(config.inType.mode, config.width, config.height),
				exec: (inputs) => {
					let p = new Progress();
					(async () => {
						let inputBlob = inputs[0].cast(config.inType);
						let inputCanvas = await inputBlob.type.parse(inputBlob.value);
						// resize the image
						let newCanvas = new OffscreenCanvas(config.width, config.height);
						let ctx = newCanvas.getContext('2d');
						if (ctx == null) return Progress.instacrash("missing ctx", newCanvas);
						ctx.drawImage(inputCanvas, 0, 0, config.width, config.height);
						// finish
						let blob = await newCanvas.convertToBlob({ type: "image/png" });
						return new MediaValue(new ImageMediaType(config.inType.mode, config.width, config.height), blob);
					})().then((v) => p.setResult(v));
					return p;
				}
			})
		],
		tryAdapt: (config, setupResult, input, newType) => newType instanceof ImageMediaType ? { config: { inType: newType, width: config.width, height: config.height }, setupResult } : { config, setupResult },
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
		config: { inType: new ImageMediaType("RGBA", 500, 500), width: 1920, height: 1080 },
		rawSetupResult: {},
		operator: mo_resize
	});
	app.registerSerializer(
		"resize", mo_resize,
		(c) => ({ inType: c.inType.toJSON(), width: c.width, height: c.height }),
		Utils.bindObj(["inType", "width", "height"], (d) => ({
			inType: ImageMediaType.fromJSON(d.inType),
			width: clamp(d.width, 1),
			height: clamp(d.height, 1)
		}))
	);
	/** @type {MediaOperatorDefinition<{ width: number, height: number, r: number, g: number, b: number }, { inType: ImageMediaType }>} */
	let mo_background = {
		slowSetup: async (config) => ({ inType: new ImageMediaType("RGBA", config.width, config.height) }),
		getInputs: (config) => [config.inType],
		getOutputs: (config) => [
			/** @type {MediaOperatorDefinedOutput<ImageMediaType>} */({
				type: new ImageMediaType("RGB", config.width, config.height),
				exec: (inputs) => {
					let p = new Progress();
					(async () => {
						let inputBlob = inputs[0].cast(config.inType);
						let inputCanvas = await inputBlob.type.parse(inputBlob.value);
						// apply background
						let newCanvas = new OffscreenCanvas(config.width, config.height);
						let ctx = newCanvas.getContext('2d');
						if (ctx == null) return Progress.instacrash("missing ctx", newCanvas);
						ctx.fillStyle = Utils.colorRGBToHex(config);
						ctx.fillRect(0, 0, config.width, config.height);
						ctx.drawImage(inputCanvas, 0, 0);
						// finish
						let blob = await newCanvas.convertToBlob({ type: "image/png" });
						return new MediaValue(new ImageMediaType("RGB", config.width, config.height), blob);
					})().then((v) => p.setResult(v));
					return p;
				}
			})
		],
		tryAdapt: (config, setupResult, input, newType) => newType instanceof ImageMediaType ? {
			config: Object.assign({}, config, { width: newType.width, height: newType.height }),
			setupResult: { inType: new ImageMediaType("RGBA", newType.width, newType.height) }
		} : { config, setupResult },
		configEquals: (a, b) => a.inType.equals(b.inType) && a.width == b.width && a.height == b.height,
		makePreviewElement: (config) => {
			let e = document.createElement("div");
			e.innerHTML = `<h4>Add Background</h4><p>Color: ${Utils.colorRGBToHex(config)}</p>`;
			return e;
		},
		dialog: OpEditDialog.createProvider((element, currentConfig) => {
			// Build content
			element.appendChild(document.createElement("h4")).innerText = "Background Color:";
			let colorInput = element.appendChild(document.createElement("input"));
				colorInput.setAttribute("type", "color");
				colorInput.value = Utils.colorRGBToHex(currentConfig);
			// New config provider
			return () => Object.assign({}, currentConfig, Utils.colorHexToRGB(colorInput.value));
		})
	}
	app.addPaletteItem({
		config: { width: 1920, height: 1080, r: 0, g: 0, b: 0 },
		rawSetupResult: { inType: new ImageMediaType("RGBA", 1920, 1080) },
		operator: mo_background
	});
	app.registerSerializer(
		"background", mo_background,
		(c) => c,
		Utils.bindObj(["width", "height", "r", "g", "b"], (d) => ({
			width: clamp(d.width, 1),
			height: clamp(d.height, 1),
			r: clamp(d.r, 0, 255),
			g: clamp(d.g, 0, 255),
			b: clamp(d.b, 0, 255)
		}))
	);
})();
