import type { Request, Response } from "express";

import analyticsService from "./analytics.service.ts";

function sendError(res: Response, error: unknown, message: string) {
  console.error("[analytics]", error);
  res.status(500).json({ success: false, message });
}

const getAdminAnalytics = async (_req: Request, res: Response) => {
  try {
    const [stats, bookingsPerManager, monthlyRevenue, statusDistribution, mostPopularPackages, awaitingPayment] =
      await Promise.all([
        analyticsService.platformStats(),
        analyticsService.bookingsPerManager(),
        analyticsService.monthlyRevenue(),
        analyticsService.bookingStatusDistribution(),
        analyticsService.mostPopularPackages(6),
        analyticsService.awaitingPaymentBookings(),
      ]);
    res.json({
      success: true,
      data: {
        stats,
        bookingsPerManager,
        monthlyRevenue,
        statusDistribution,
        mostPopularPackages,
        awaitingPayment,
      },
    });
  } catch (error) {
    sendError(res, error, "Could not load platform analytics.");
  }
};

const getManagerAnalytics = async (req: Request, res: Response) => {
  try {
    const managerId = req.authUser!.id;
    const match = { managerId };
    const [stats, monthlyRevenue, statusDistribution, mostPopularPackages, awaitingPayment] =
      await Promise.all([
        analyticsService.managerStats(managerId),
        analyticsService.monthlyRevenue(match),
        analyticsService.bookingStatusDistribution(match),
        analyticsService.mostPopularPackages(5, match),
        analyticsService.awaitingPaymentBookings(match),
      ]);
    res.json({
      success: true,
      data: {
        stats,
        monthlyRevenue,
        statusDistribution,
        mostPopularPackages,
        awaitingPayment,
      },
    });
  } catch (error) {
    sendError(res, error, "Could not load manager analytics.");
  }
};

const getCustomerAnalytics = async (req: Request, res: Response) => {
  try {
    const stats = await analyticsService.customerStats(req.authUser!.id);
    res.json({ success: true, data: { stats } });
  } catch (error) {
    sendError(res, error, "Could not load customer analytics.");
  }
};

export default {
  getAdminAnalytics,
  getManagerAnalytics,
  getCustomerAnalytics,
};
