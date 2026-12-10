import * as auth from './auth';
import * as chat from './chat';
import * as marketplace from './marketplace';
import * as notifications from './notifications';
import * as tracking from './tracking';

/**
 * API que usan las pantallas. Todas las funciones reciben el token de sesión
 * y derivan la identidad de ahí, igual que lo haría un servidor.
 */
export const api = {
  getCurrentUser: auth.getCurrentUser,
  updateProfile: auth.updateProfile,
  updateLocation: auth.updateLocation,
  setMode: auth.setMode,

  createRequest: marketplace.createRequest,
  listMyRequests: marketplace.listMyRequests,
  getRequestDetail: marketplace.getRequestDetail,
  acceptOffer: marketplace.acceptOffer,
  cancelRequest: marketplace.cancelRequest,
  completeRequest: marketplace.completeRequest,
  listJobFeed: marketplace.listJobFeed,
  getJob: marketplace.getJob,
  makeOffer: marketplace.makeOffer,
  withdrawOffer: marketplace.withdrawOffer,

  getTracking: tracking.getTracking,
  shareLiveLocation: tracking.shareLiveLocation,
  markArrived: tracking.markArrived,
  listActiveDeliveries: tracking.listActiveDeliveries,

  getConversation: chat.getConversation,
  sendMessage: chat.sendMessage,

  listNotifications: notifications.listNotifications,
  markNotificationsRead: notifications.markNotificationsRead,
};

export { ApiError, errorMessage } from './errors';
export type { CreateRequestInput, JobDetail, JobFeed, MyRequestItem, OfferView, RequestDetail } from './marketplace';
export type { LiveInfo, LivePointInput, Tracking } from './tracking';
export { STALE_AFTER_MS } from './tracking';
export type { Conversation } from './chat';
export type { RegisterInput, ProfilePatch } from './auth';
