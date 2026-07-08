let _base64: string | null = null;
let _uri: string | null = null;
let _mimeType: string = "image/jpeg";
let _width: number = 0;
let _height: number = 0;

export const imageStore = {
  get: () => ({
    base64: _base64,
    uri: _uri,
    mimeType: _mimeType,
    width: _width,
    height: _height,
  }),
  set: (
    base64: string,
    uri: string,
    mimeType: string = "image/jpeg",
    width: number = 0,
    height: number = 0,
  ) => {
    _base64 = base64;
    _uri = uri;
    _mimeType = mimeType;
    _width = width;
    _height = height;
  },
  clear: () => {
    _base64 = null;
    _uri = null;
    _mimeType = "image/jpeg";
    _width = 0;
    _height = 0;
  },
};
