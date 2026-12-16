const mongoose = require("mongoose");

const applicationSchema = new mongoose.Schema(
  {
    // Both set from the authenticated user / looked-up job, never trusted from the client.
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // covered by the compound unique index below
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: [true, "Phone is required"], trim: true },
    experience: { type: Number, required: [true, "Experience is required"], min: 0, max: 50 },
    location: { type: String, trim: true, default: "" },
    resumeFilename: { type: String, trim: true, default: "", maxlength: 200 },
    coverLetter: { type: String, required: [true, "Cover letter is required"], trim: true, maxlength: 4000 },
    // Private to recruiters/admins. Never returned to the candidate.
    recruiterNotes: { type: String, trim: true, maxlength: 2000, default: "" },
    status: {
      type: String,
      enum: ["Applied", "Under Review", "Shortlisted", "Interview", "Selected", "Rejected"],
      default: "Applied",
    },
  },
  { timestamps: true }
);

applicationSchema.index({ userId: 1, jobId: 1 }, { unique: true }); // one application per job per user

module.exports = mongoose.model("Application", applicationSchema);
