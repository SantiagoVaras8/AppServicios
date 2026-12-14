import * as applications from './applications';
import * as auth from './auth';
import * as chat from './chat';
import * as marketplace from './marketplace';
import * as moderation from './moderation';
import * as notifications from './notifications';
import * as outbox from './outbox';
import * as privacy from './privacy';
import * as tracking from './tracking';
import * as trips from './trips';
import * as verification from './verification';

/**
 * API que usan las pantallas. Todas las funciones reciben el token de sesión
 * y derivan la identidad de ahí, igual que lo haría un servidor.
 */
export const api = {
  getCurrentUser: auth.getCurrentUser,
  updateProfile: auth.updateProfile,
  updateLocation: auth.updateLocation,
  setMode: auth.setMode,
  submitIdentity: auth.submitIdentity,
  acceptLegalTerms: auth.acceptLegalTerms,
  updateTrades: auth.updateTrades,

  getContactStatus: verification.getContactStatus,
  sendVerificationCode: verification.sendVerificationCode,
  confirmVerificationCode: verification.confirmVerificationCode,
  correctUnverifiedContact: verification.correctUnverifiedContact,
  requestPhoneChange: verification.requestPhoneChange,
  /** Solo en desarrollo: el email y el SMS de la demo no salen de verdad. */
  devPeekCode: verification.devPeekCode,

  deleteAccount: privacy.deleteAccount,

  getReportState: moderation.getReportState,
  createReport: moderation.createReport,

  getMyApplication: applications.getMyApplication,
  getMyApplicationPhotos: applications.getMyApplicationPhotos,
  submitApplication: applications.submitApplication,

  // Panel de revisión: el backend exige rol de revisor en cada una.
  listApplications: applications.listApplications,
  getApplicationForReview: applications.getApplicationForReview,
  getReviewMedia: applications.getReviewMedia,
  reviewApplication: applications.reviewApplication,
  listOutbox: outbox.listOutbox,
  listReports: moderation.listReports,
  resolveReport: moderation.resolveReport,
  listProviders: moderation.listProviders,
  getProviderModeration: moderation.getProviderModeration,
  suspendProvider: moderation.suspendProvider,
  reinstateProvider: moderation.reinstateProvider,

  createRequest: marketplace.createRequest,
  listMyRequests: marketplace.listMyRequests,
  getRequestDetail: marketplace.getRequestDetail,
  acceptOffer: marketplace.acceptOffer,
  cancelRequest: marketplace.cancelRequest,
  completeJob: marketplace.completeJob,
  listJobFeed: marketplace.listJobFeed,
  getJob: marketplace.getJob,
  makeOffer: marketplace.makeOffer,
  withdrawOffer: marketplace.withdrawOffer,

  getTracking: tracking.getTracking,
  shareLiveLocation: tracking.shareLiveLocation,
  markArrived: tracking.markArrived,
  listActiveDeliveries: tracking.listActiveDeliveries,

  startTrip: trips.startTrip,
  rescheduleArrival: trips.rescheduleArrival,
  releaseProvider: trips.releaseProvider,

  getConversation: chat.getConversation,
  sendMessage: chat.sendMessage,

  listNotifications: notifications.listNotifications,
  markNotificationsRead: notifications.markNotificationsRead,
};

export { ApiError, errorMessage } from './errors';
export type { CreateRequestInput, JobDetail, JobFeed, MyRequestItem, OfferView, RequestDetail } from './marketplace';
export type { LiveInfo, LivePointInput, Tracking } from './tracking';
export { STALE_AFTER_MS } from './tracking';
export type { TripPlan } from './trip-plan';
export type { Conversation } from './chat';
export type { RegisterInput, ProfilePatch } from './auth';
export type {
  ApplicationPhotosInput,
  ApplicationReview,
  ApplicationSummary,
  MyApplication,
  ReviewDecision,
  ReviewMedia,
  SubmitApplicationInput,
} from './applications';
export type { ChannelStatus, ContactStatus } from './verification';
export type {
  MyReportState,
  ProviderModeration,
  ProviderStanding,
  ProviderSummary,
  ReportSummary,
} from './moderation';
