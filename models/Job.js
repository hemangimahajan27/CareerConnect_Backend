const mongoose = require("mongoose");

const jobSchema = new mongoose.Schema(
  {
    title: { type: String, required: [true, "Job title is required"], trim: true, minlength: 3, maxlength: 120 },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: [true, "Company is required"] },
    // Owner. Always set from req.user.userId on the server, never from the request body.
    recruiterId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    location: { type: String, required: [true, "Location is required"], trim: true, minlength: [2, "Location must be at least 2 characters"], maxlength: 80 },
    employmentType: {
      type: String,
      enum: { values: ["Full-time", "Part-time", "Contract", "Internship", "Remote"], message: "Invalid employment type" },
      default: "Full-time",
    },
    salaryMin: { type: Number, min: 0, default: 0 },
    salaryMax: { type: Number, min: 0, default: 0 },
    experienceMin: { type: Number, min: 0, max: 50, default: 0 },
    experienceMax: { type: Number, min: 0, max: 50, default: 0 },
    skills: { type: [String], default: [] },
    description: { type: String, required: [true, "Description is required"], trim: true, minlength: [10, "Description must be at least 10 characters"], maxlength: 4000 },
    status: { type: String, enum: ["open", "closed"], default: "open" },
  },
  { timestamps: true }
);

jobSchema.pre("validate", function (next) {
  if (this.salaryMax < this.salaryMin) this.invalidate("salaryMax", "salaryMax cannot be less than salaryMin");
  if (this.experienceMax < this.experienceMin)
    this.invalidate("experienceMax", "experienceMax cannot be less than experienceMin");
  next();
});

// Indexes match the real queries (see docs/PERFORMANCE_REVIEW.md):
jobSchema.index({ status: 1, createdAt: -1, _id: -1 });   // public list: open jobs, newest first, stable pages
jobSchema.index({ recruiterId: 1, createdAt: -1 });        // recruiter "my jobs" list
jobSchema.index({ company: 1 });                           // jobs per company

module.exports = mongoose.model("Job", jobSchema);
