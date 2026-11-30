import type { RequestHandler } from 'express';
import { z } from 'zod';
import { mailStatus } from './email.service.js';
import { success } from '../../utils/api-response.util.js';
export const getMailStatus: RequestHandler = async (req, res) => {
  success(
    res,
    await mailStatus(
      z
        .string()
        .regex(/^[a-f\d]{24}$/i)
        .parse(req.params.id),
    ),
  );
};
