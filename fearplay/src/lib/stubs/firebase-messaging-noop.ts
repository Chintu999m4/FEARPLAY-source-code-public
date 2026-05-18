// Stub for firebase/messaging — used when Firebase config is not set.
export const getMessaging = () => ({});
export const getToken = async () => null;
export const onMessage = () => () => {};
export const isSupported = async () => false;
export default { getMessaging, getToken, onMessage, isSupported };
